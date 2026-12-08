export interface SampleBugCase {
  id: string;
  title: string;
  category: 'Syntax Error' | 'Logical Error' | 'Runtime Error' | 'Valid Reference';
  description: string;
  sourceCode: string;
  errorMessage: string;
  testCases: string;
}

export const SAMPLE_BUG_CASES: SampleBugCase[] = [
  {
    id: 'syntax-missing-colon',
    title: 'Missing Colon & Unclosed Expression (Syntax Error)',
    category: 'Syntax Error',
    description: 'Factorial function with a missing colon on the if-statement and unclosed parenthesis.',
    sourceCode: `def factorial(n):
    if n < 0:
        raise ValueError("n must be non-negative")
    if n <= 1
        return 1
    return n * factorial(n - 1`,
    errorMessage: `  File "submitted.py", line 4
    if n <= 1
             ^
SyntaxError: expected ':'`,
    testCases: `def test_factorial():
    assert factorial(0) == 1
    assert factorial(1) == 1
    assert factorial(5) == 120`,
  },
  {
    id: 'logical-binary-search',
    title: 'Binary Search Off-By-One & Infinite Loop (Logical Error)',
    category: 'Logical Error',
    description:
      'Classic binary search bug: wrong upper bound update (high = mid instead of mid - 1 or loop condition) causing incorrect index or infinite loop.',
    sourceCode: `def binary_search(arr, target):
    low = 0
    high = len(arr) - 1
    while low <= high:
        mid = (low + high) // 2
        if arr[mid] == target:
            return mid
        elif arr[mid] < target:
            low = mid
        else:
            high = mid - 1
    return -1`,
    errorMessage:
      'Execution hangs (infinite loop) when target is greater than arr[mid] and low + 1 == high, e.g. binary_search([1, 3, 5], 4).',
    testCases: `def test_found():
    assert binary_search([1, 3, 5, 7, 9], 1) == 0
    assert binary_search([1, 3, 5, 7, 9], 7) == 3
    assert binary_search([1, 3, 5, 7, 9], 9) == 4

def test_not_found():
    assert binary_search([1, 3, 5, 7, 9], 4) == -1
    assert binary_search([], 10) == -1`,
  },
  {
    id: 'runtime-average-empty',
    title: 'ZeroDivisionError on Empty Input (Runtime Error)',
    category: 'Runtime Error',
    description: 'Computes moving average of positive numbers, crashing with ZeroDivisionError when list has no positive values.',
    sourceCode: `def average_positive(numbers):
    positives = [x for x in numbers if x > 0]
    total = sum(positives)
    return total / len(positives)`,
    errorMessage: `Traceback (most recent call last):
  File "submitted.py", line 4, in average_positive
    return total / len(positives)
ZeroDivisionError: division by zero`,
    testCases: `def test_normal():
    assert average_positive([1, -2, 3, 5]) == 3.0

def test_empty_or_non_positive():
    assert average_positive([]) == 0.0
    assert average_positive([-5, 0, -1]) == 0.0`,
  },
  {
    id: 'valid-palindrome',
    title: 'Already Valid Palindrome Checker (Control Case)',
    category: 'Valid Reference',
    description: 'Clean, working Python code to verify analyzer and validator behavior on already-correct inputs.',
    sourceCode: `def is_palindrome(text: str) -> bool:
    cleaned = "".join(ch.lower() for ch in text if ch.isalnum())
    return cleaned == cleaned[::-1]`,
    errorMessage: '',
    testCases: `def test_palindromes():
    assert is_palindrome("A man, a plan, a canal: Panama") is True
    assert is_palindrome("racecar") is True
    assert is_palindrome("python") is False`,
  },
];
