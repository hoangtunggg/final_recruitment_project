"""No model loading: verify ordered-batch reuse cannot mix padding peers or requests."""
import ast
import contextvars
import hashlib
from pathlib import Path


def test_memo_preserves_batch_order_size_and_request_scope():
    tree = ast.parse((Path(__file__).parent / 'product_demo.py').read_text())
    function = next(node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == 'ordered_encode')
    calls = []

    def encoder(values, batch_size):
        calls.append((values, batch_size))
        return object()

    memo = contextvars.ContextVar('test_memo', default=None)
    namespace = {'MEMO': memo, 'hashlib': hashlib, 'original_encode': encoder}
    exec(compile(ast.Module(body=[function], type_ignores=[]), '<ordered_encode>', 'exec'), namespace)
    encode = namespace['ordered_encode']
    token = memo.set({})
    first = encode(['query: A', 'passage: B'], 4)
    assert encode(['query: A', 'passage: B'], 4) is first
    assert encode(['passage: B', 'query: A'], 4) is not first
    assert encode(['query: A', 'passage: B'], 8) is not first
    assert encode(['query: A'], 4) is not first
    assert len(calls) == 4
    memo.reset(token)
    assert encode(['query: A', 'passage: B'], 4) is not first
    assert len(calls) == 5
    token = memo.set({})
    assert encode(['query: A', 'passage: B'], 4) is not first
    assert len(calls) == 6
    memo.reset(token)
