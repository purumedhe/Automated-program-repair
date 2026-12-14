/* Dedicated Web Worker for isolated browser-side Python analysis & execution via Pyodide.
 * Main thread enforces hard timeouts via worker.terminate() on infinite loops.
 */

let pyodide = null;
let pyodideInitPromise = null;

const PYODIDE_INDEX_URL = 'https://cdn.jsdelivr.net/pyodide/v0.27.5/full/';

const PYTHON_ENGINE_CODE = `
import ast
import builtins
import io
import json
import sys
import time
import traceback
import types
import unittest

# Register QuixBugs helper module 'node' so graph/linked-list benchmarks run seamlessly
_node_mod = types.ModuleType('node')
class _QuixNode:
    def __init__(self, value=None, successor=None, successors=None, predecessors=None, incoming_nodes=None, outgoing_nodes=None):
        self.value = value
        self.successor = successor
        self.successors = [] if successors is None else successors
        self.predecessors = [] if predecessors is None else predecessors
        self.incoming_nodes = [] if incoming_nodes is None else incoming_nodes
        self.outgoing_nodes = [] if outgoing_nodes is None else outgoing_nodes
_node_mod.Node = _QuixNode
sys.modules['node'] = _node_mod

BUILTIN_NAMES = set(dir(builtins)) | {'__name__', '__file__', '__doc__', '__package__', '__builtins__'}

class ScopeVisitor(ast.NodeVisitor):
    def __init__(self):
        self.scopes = [set()]
        self.imports = []
        self.functions = []
        self.classes = []
        self.all_refs = set()
        self.undefined = set()
        self.findings = []
        self.imported_symbols = {}
        self.used_symbols = set()

    def push_scope(self, initial=None):
        self.scopes.append(set(initial or ()))

    def pop_scope(self):
        self.scopes.pop()

    def define(self, name):
        if name and name != '_':
            self.scopes[-1].add(name)

    def is_defined(self, name):
        for scope in reversed(self.scopes):
            if name in scope:
                return True
        return name in BUILTIN_NAMES

    def bind_target(self, target):
        if isinstance(target, ast.Name):
            self.define(target.id)
        elif isinstance(target, (ast.Tuple, ast.List)):
            for elt in target.elts:
                self.bind_target(elt)
        elif isinstance(target, ast.Starred):
            self.bind_target(target.value)

    def visit_Import(self, node):
        for alias in node.names:
            mod_name = alias.name
            as_name = alias.asname or mod_name.split('.')[0]
            self.imports.append(mod_name)
            self.define(as_name)
            self.imported_symbols[as_name] = node.lineno

    def visit_ImportFrom(self, node):
        mod = node.module or ''
        for alias in node.names:
            if alias.name == '*':
                continue
            as_name = alias.asname or alias.name
            self.imports.append(f"{mod}.{alias.name}" if mod else alias.name)
            self.define(as_name)
            self.imported_symbols[as_name] = node.lineno

    def visit_FunctionDef(self, node):
        self.define(node.name)
        args = [a.arg for a in node.args.posonlyargs + node.args.args + node.args.kwonlyargs]
        if node.args.vararg:
            args.append('*' + node.args.vararg.arg)
        if node.args.kwarg:
            args.append('**' + node.args.kwarg.arg)
        self.functions.append({'name': node.name, 'line': node.lineno, 'args': args})

        # Check mutable default arguments
        for default in list(node.args.defaults) + [d for d in node.args.kw_defaults if d is not None]:
            if isinstance(default, (ast.List, ast.Dict, ast.Set)):
                self.findings.append({
                    'code': 'W0102',
                    'severity': 'warning',
                    'line': node.lineno,
                    'message': f"Dangerous mutable default argument in function '{node.name}'."
                })

        # Shadowing builtin check
        if node.name in BUILTIN_NAMES:
            self.findings.append({
                'code': 'W0622',
                'severity': 'warning',
                'line': node.lineno,
                'message': f"Function '{node.name}' shadows Python built-in."
            })

        # Cyclomatic complexity estimate
        branches = 1
        for child in ast.walk(node):
            if isinstance(child, (ast.If, ast.While, ast.For, ast.AsyncFor, ast.ExceptHandler, ast.IfExp, ast.With)):
                branches += 1
            elif isinstance(child, ast.BoolOp):
                branches += len(child.values) - 1
        if branches > 12:
            self.findings.append({
                'code': 'C901',
                'severity': 'info',
                'line': node.lineno,
                'message': f"Function '{node.name}' has elevated cyclomatic complexity ({branches})."
            })

        # Check unreachable code inside function body
        self._check_unreachable(node.body)

        # Visit defaults in enclosing scope
        for d in node.args.defaults:
            self.visit(d)
        for d in node.args.kw_defaults:
            if d is not None:
                self.visit(d)

        # Pre-collect global/nonlocal in body
        param_names = [a.arg for a in node.args.posonlyargs + node.args.args + node.args.kwonlyargs]
        if node.args.vararg:
            param_names.append(node.args.vararg.arg)
        if node.args.kwarg:
            param_names.append(node.args.kwarg.arg)

        self.push_scope(param_names)
        for stmt in node.body:
            self.visit(stmt)
        self.pop_scope()

    def visit_AsyncFunctionDef(self, node):
        self.visit_FunctionDef(node)

    def visit_ClassDef(self, node):
        self.define(node.name)
        methods = [n.name for n in node.body if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef))]
        self.classes.append({'name': node.name, 'line': node.lineno, 'methods': methods})
        for base in node.bases:
            self.visit(base)
        self.push_scope()
        for stmt in node.body:
            self.visit(stmt)
        self.pop_scope()

    def visit_Lambda(self, node):
        param_names = [a.arg for a in node.args.posonlyargs + node.args.args + node.args.kwonlyargs]
        if node.args.vararg:
            param_names.append(node.args.vararg.arg)
        if node.args.kwarg:
            param_names.append(node.args.kwarg.arg)
        self.push_scope(param_names)
        self.visit(node.body)
        self.pop_scope()

    def visit_ListComp(self, node):
        self._visit_comp(node.generators, [node.elt])

    def visit_SetComp(self, node):
        self._visit_comp(node.generators, [node.elt])

    def visit_GeneratorExp(self, node):
        self._visit_comp(node.generators, [node.elt])

    def visit_DictComp(self, node):
        self._visit_comp(node.generators, [node.key, node.value])

    def _visit_comp(self, generators, elts):
        self.push_scope()
        for gen in generators:
            self.visit(gen.iter)
            self.bind_target(gen.target)
            for if_clause in gen.ifs:
                self.visit(if_clause)
        for elt in elts:
            self.visit(elt)
        self.pop_scope()

    def visit_For(self, node):
        self.visit(node.iter)
        self.bind_target(node.target)
        self._check_unreachable(node.body)
        for s in node.body:
            self.visit(s)
        for s in node.orelse:
            self.visit(s)

    def visit_With(self, node):
        for item in node.items:
            self.visit(item.context_expr)
            if item.optional_vars is not None:
                self.bind_target(item.optional_vars)
        for s in node.body:
            self.visit(s)

    def visit_Try(self, node):
        for s in node.body:
            self.visit(s)
        for h in node.handlers:
            if h.type is None:
                self.findings.append({
                    'code': 'E722',
                    'severity': 'warning',
                    'line': h.lineno,
                    'message': "Bare 'except:' clause catches SystemExit and KeyboardInterrupt; specify an exception type."
                })
            else:
                self.visit(h.type)
            self.push_scope([h.name] if h.name else [])
            for s in h.body:
                self.visit(s)
            self.pop_scope()
        for s in node.orelse:
            self.visit(s)
        for s in node.finalbody:
            self.visit(s)

    def visit_Assign(self, node):
        self.visit(node.value)
        for t in node.targets:
            if isinstance(t, ast.Name) and t.id in BUILTIN_NAMES:
                self.findings.append({
                    'code': 'W0622',
                    'severity': 'warning',
                    'line': node.lineno,
                    'message': f"Assignment to '{t.id}' shadows Python built-in."
                })
            self.bind_target(t)

    def visit_AnnAssign(self, node):
        if node.value is not None:
            self.visit(node.value)
        self.bind_target(node.target)

    def visit_AugAssign(self, node):
        self.visit(node.value)
        if isinstance(node.target, ast.Name):
            if not self.is_defined(node.target.id):
                self.undefined.add(node.target.id)
            self.used_symbols.add(node.target.id)

    def visit_NamedExpr(self, node):
        self.visit(node.value)
        self.bind_target(node.target)

    def visit_Global(self, node):
        for name in node.names:
            self.define(name)

    def visit_Nonlocal(self, node):
        for name in node.names:
            self.define(name)

    def visit_Name(self, node):
        self.all_refs.add(node.id)
        if isinstance(node.ctx, ast.Load):
            self.used_symbols.add(node.id)
            if not self.is_defined(node.id):
                self.undefined.add(node.id)
        elif isinstance(node.ctx, ast.Store):
            self.define(node.id)

    def _check_unreachable(self, stmts):
        terminated = False
        for s in stmts:
            if terminated:
                self.findings.append({
                    'code': 'W0101',
                    'severity': 'warning',
                    'line': s.lineno,
                    'message': 'Unreachable statement detected after return/raise/break/continue.'
                })
                break
            if isinstance(s, (ast.Return, ast.Raise, ast.Break, ast.Continue)):
                terminated = True

def _extract_syntax_error(err, source_code):
    lines = source_code.splitlines()
    lineno = getattr(err, 'lineno', 1) or 1
    offset = getattr(err, 'offset', 1) or 1
    code_line = lines[lineno - 1] if 0 < lineno <= len(lines) else ''
    return {
        'line': int(lineno),
        'column': int(offset),
        'message': getattr(err, 'msg', str(err)),
        'codeLine': code_line,
    }

def _run_static_checks(source_code, tree):
    visitor = ScopeVisitor()
    visitor.visit(tree)

    # Check unused imports
    for sym, lineno in visitor.imported_symbols.items():
        if sym not in visitor.used_symbols:
            visitor.findings.append({
                'code': 'W0611',
                'severity': 'info',
                'line': lineno,
                'message': f"Imported symbol '{sym}' appears unused."
            })

    # Line length warning
    for idx, line in enumerate(source_code.splitlines(), start=1):
        if len(line) > 100:
            visitor.findings.append({
                'code': 'E501',
                'severity': 'info',
                'line': idx,
                'message': f"Line exceeds 100 characters ({len(line)} chars)."
            })

    # Undefined names become static errors
    for undef in sorted(visitor.undefined):
        visitor.findings.append({
            'code': 'E0602',
            'severity': 'error',
            'line': 1,
            'message': f"Potentially undefined variable or symbol '{undef}'."
        })

    return visitor

def analyze_bug(source_code, error_message=''):
    lines = source_code.splitlines()
    try:
        compile(source_code, '<submitted.py>', 'exec')
        tree = ast.parse(source_code)
    except SyntaxError as e:
        err_info = _extract_syntax_error(e, source_code)
        return json.dumps({
            'analyzerEngine': 'pyodide-ast',
            'lineCount': len(lines),
            'syntaxValid': False,
            'syntaxErrors': [err_info],
            'functions': [],
            'classes': [],
            'imports': [],
            'variableRefs': [],
            'undefinedNames': [],
            'likelyLocation': f"Line {err_info['line']}, Col {err_info['column']}",
            'summary': f"SyntaxError at line {err_info['line']}: {err_info['message']}",
        })

    visitor = _run_static_checks(source_code, tree)
    return json.dumps({
        'analyzerEngine': 'pyodide-ast',
        'lineCount': len(lines),
        'syntaxValid': True,
        'syntaxErrors': [],
        'functions': visitor.functions,
        'classes': visitor.classes,
        'imports': sorted(set(visitor.imports)),
        'variableRefs': sorted(visitor.all_refs),
        'undefinedNames': sorted(visitor.undefined),
        'likelyLocation': None,
        'summary': (
            f"Syntactically valid Python module ({len(lines)} lines, "
            f"{len(visitor.functions)} function(s), {len(visitor.classes)} class(es)). "
            + (f"Detected {len(visitor.undefined)} potentially undefined symbol(s)." if visitor.undefined else "No static syntax errors detected.")
        ),
    })

def validate_candidate(candidate_code, original_functions_json, test_code=''):
    started = time.perf_counter()
    orig_funcs = json.loads(original_functions_json) if original_functions_json else []

    # Stage A: Syntax Validation
    try:
        compiled = compile(candidate_code, '<candidate.py>', 'exec')
        tree = ast.parse(candidate_code)
    except SyntaxError as e:
        err_info = _extract_syntax_error(e, candidate_code)
        return json.dumps({
            'syntax': {'passed': False, 'errors': [err_info]},
            'ast': {
                'passed': False,
                'functions': [],
                'classes': [],
                'imports': [],
                'undefinedNames': [],
                'structuralWarnings': ['AST parsing skipped due to SyntaxError.'],
                'preservedApi': False,
            },
            'staticAnalysis': {
                'passed': False,
                'toolLabel': 'Pyodide AST + Pyflakes/Lint Rules',
                'findings': [{'code': 'E999', 'severity': 'error', 'line': err_info['line'], 'message': err_info['message']}],
                'errorCount': 1,
                'warningCount': 0,
                'qualityScore': 0.0,
            },
            'testing': {
                'executed': False,
                'passedAll': False,
                'totalTests': 0,
                'passedTests': 0,
                'failedTests': 0,
                'timedOut': False,
                'runtimeError': 'Skipped because Syntax Validation failed.',
                'results': [],
                'passRate': 0.0,
            },
            'validationTimeMs': round((time.perf_counter() - started) * 1000, 2),
        })

    # Stage B & C: AST + Static Analysis
    visitor = _run_static_checks(candidate_code, tree)
    cand_func_names = [f['name'] for f in visitor.functions]
    cand_class_names = [c['name'] for c in visitor.classes]

    structural_warnings = []
    preserved_api = True
    missing_funcs = [fn for fn in orig_funcs if fn not in cand_func_names]
    if missing_funcs:
        preserved_api = False
        structural_warnings.append(
            f"Original function(s) removed or renamed: {', '.join(missing_funcs)}"
        )

    undefined_names = sorted(visitor.undefined)
    ast_passed = (len(undefined_names) == 0)

    error_count = sum(1 for f in visitor.findings if f['severity'] == 'error')
    warning_count = sum(1 for f in visitor.findings if f['severity'] == 'warning')
    info_count = sum(1 for f in visitor.findings if f['severity'] == 'info')
    quality_score = max(0.0, round(1.0 - (0.30 * error_count) - (0.10 * warning_count) - (0.03 * info_count), 4))

    # Stage D: Automated Testing
    test_results = []
    runtime_error = None
    executed = False
    test_src = (test_code or '').strip()

    if test_src:
        executed = True
        ns = {'__name__': '__apr_candidate__'}
        stdout_buf = io.StringIO()
        old_stdout = sys.stdout
        try:
            sys.stdout = stdout_buf
            exec(compiled, ns, ns)
            test_compiled = compile(test_src, '<tests.py>', 'exec')
            exec(test_compiled, ns, ns)

            # Collect unittest.TestCase subclasses if any
            suite = unittest.TestSuite()
            loader = unittest.TestLoader()
            for obj in list(ns.values()):
                if isinstance(obj, type) and issubclass(obj, unittest.TestCase) and obj is not unittest.TestCase:
                    suite.addTests(loader.loadTestsFromTestCase(obj))

            if suite.countTestCases() > 0:
                for test in suite:
                    t0 = time.perf_counter()
                    res = unittest.TestResult()
                    test.run(res)
                    dt = round((time.perf_counter() - t0) * 1000, 2)
                    if res.wasSuccessful():
                        test_results.append({'name': test.id().split('.')[-1], 'passed': True, 'durationMs': dt})
                    else:
                        msg = (res.failures + res.errors)[0][1].splitlines()[-1]
                        test_results.append({'name': test.id().split('.')[-1], 'passed': False, 'message': msg, 'durationMs': dt})

            # Collect pytest-style test_* functions
            test_funcs = [
                (name, fn) for name, fn in ns.items()
                if name.startswith('test_') and callable(fn)
            ]
            for name, fn in test_funcs:
                t0 = time.perf_counter()
                try:
                    fn()
                    test_results.append({
                        'name': name,
                        'passed': True,
                        'durationMs': round((time.perf_counter() - t0) * 1000, 2),
                    })
                except Exception as te:
                    test_results.append({
                        'name': name,
                        'passed': False,
                        'message': f"{type(te).__name__}: {te}",
                        'durationMs': round((time.perf_counter() - t0) * 1000, 2),
                    })

            # If user supplied raw top-level assert statements without test_* functions
            if not test_results:
                test_results.append({
                    'name': 'inline_assertions',
                    'passed': True,
                    'message': 'All top-level assertions executed without error.',
                    'durationMs': 0.1,
                })

        except Exception as exc:
            runtime_error = f"{type(exc).__name__}: {exc}"
            tb_lines = traceback.format_exc().splitlines()
            short_msg = tb_lines[-1] if tb_lines else runtime_error
            test_results.append({
                'name': 'module_or_inline_execution',
                'passed': False,
                'message': short_msg,
                'durationMs': 0.1,
            })
        finally:
            sys.stdout = old_stdout
            try:
                ns.clear()
            except Exception:
                pass

    total_tests = len(test_results)
    passed_tests = sum(1 for r in test_results if r['passed'])
    failed_tests = total_tests - passed_tests
    passed_all = (total_tests > 0 and failed_tests == 0 and runtime_error is None) if executed else True
    pass_rate = (passed_tests / total_tests) if total_tests > 0 else (0.0 if runtime_error else 1.0)

    return json.dumps({
        'syntax': {'passed': True, 'errors': []},
        'ast': {
            'passed': ast_passed,
            'functions': cand_func_names,
            'classes': cand_class_names,
            'imports': sorted(set(visitor.imports)),
            'undefinedNames': undefined_names,
            'structuralWarnings': structural_warnings,
            'preservedApi': preserved_api,
        },
        'staticAnalysis': {
            'passed': error_count == 0,
            'toolLabel': 'Pyodide AST + Pyflakes/Lint Rules',
            'findings': visitor.findings,
            'errorCount': error_count,
            'warningCount': warning_count,
            'qualityScore': quality_score,
        },
        'testing': {
            'executed': executed,
            'passedAll': passed_all,
            'totalTests': total_tests,
            'passedTests': passed_tests,
            'failedTests': failed_tests,
            'timedOut': False,
            'runtimeError': runtime_error,
            'results': test_results,
            'passRate': round(pass_rate, 4),
        },
        'validationTimeMs': round((time.perf_counter() - started) * 1000, 2),
    })
`;

async function ensurePyodide() {
  if (pyodide) return pyodide;
  if (!pyodideInitPromise) {
    pyodideInitPromise = (async () => {
      importScripts(PYODIDE_INDEX_URL + 'pyodide.js');
      const instance = await loadPyodide({ indexURL: PYODIDE_INDEX_URL });
      await instance.runPythonAsync(PYTHON_ENGINE_CODE);
      pyodide = instance;
      return instance;
    })();
  }
  return pyodideInitPromise;
}

self.onmessage = async (event) => {
  const { id, action, payload } = event.data;
  try {
    const py = await ensurePyodide();
    if (action === 'init') {
      self.postMessage({ id, ok: true, result: { ready: true } });
      return;
    }

    if (action === 'analyze') {
      const src = payload.sourceCode || '';
      if (src.length > 32768) {
        self.postMessage({ id, ok: false, error: 'Source code exceeds 32 KB limit.' });
        return;
      }
      py.globals.set('_apr_src', src);
      py.globals.set('_apr_err', payload.errorMessage || '');
      const raw = await py.runPythonAsync('analyze_bug(_apr_src, _apr_err)');
      py.globals.delete('_apr_src');
      py.globals.delete('_apr_err');
      self.postMessage({ id, ok: true, result: JSON.parse(raw) });
      return;
    }

    if (action === 'validate') {
      const cand = payload.candidateCode || '';
      const tests = payload.testCode || '';
      if (cand.length > 32768 || tests.length > 24576) {
        self.postMessage({ id, ok: false, error: 'Input exceeds worker size limits.' });
        return;
      }
      py.globals.set('_apr_cand', cand);
      py.globals.set('_apr_orig_funcs', JSON.stringify(payload.originalFunctions || []));
      py.globals.set('_apr_tests', tests);
      const raw = await py.runPythonAsync(
        'validate_candidate(_apr_cand, _apr_orig_funcs, _apr_tests)'
      );
      py.globals.delete('_apr_cand');
      py.globals.delete('_apr_orig_funcs');
      py.globals.delete('_apr_tests');
      self.postMessage({ id, ok: true, result: JSON.parse(raw) });
      return;
    }

    self.postMessage({ id, ok: false, error: 'Unknown worker action: ' + action });
  } catch (err) {
    self.postMessage({
      id,
      ok: false,
      error: err && err.message ? err.message : String(err),
    });
  }
};
