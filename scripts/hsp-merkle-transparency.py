#!/usr/bin/env python3
"""
Hardened Server Platform (HSP) — RFC 6962 / C2SP Merkle Transparency Log Engine
Upstream Standard: RFC 6962 Section 2.1 + C2SP tlog-checkpoint (transparency-dev/tessera & witness compatible)

Upgrades hsp-vault from a simple linear hash chain into a cryptographically verifiable
Binary Merkle Transparency Log providing:
  1. Domain-Separated Merkle Tree Hashing: Leaf = SHA256(0x00 || data), Node = SHA256(0x01 || L || R)
  2. O(log N) Merkle Inclusion Proofs (Audit Paths): proves any sealed log segment belongs to an
     anchored checkpoint without exposing neighboring segments.
  3. O(log N) Merkle Consistency Proofs: mathematically proves hsp-vault remained strictly
     append-only between any historical checkpoint size M and current size N (M <= N).
  4. C2SP Signed Checkpoints: standard 3-line checkpoint note signed by hsp-vault's TPM2/ECDSA key.
"""
import base64
import hashlib


def _largest_power_of_two_less_than(n: int) -> int:
    k = 1
    while (k << 1) < n:
        k <<= 1
    return k


def leaf_hash(data: bytes) -> bytes:
    return hashlib.sha256(b"\x00" + data).digest()


def node_hash(left: bytes, right: bytes) -> bytes:
    return hashlib.sha256(b"\x01" + left + right).digest()


def _mth(leaf_hashes: list[bytes]) -> bytes:
    n = len(leaf_hashes)
    if n == 0:
        return hashlib.sha256(b"").digest()
    if n == 1:
        return leaf_hashes[0]
    k = _largest_power_of_two_less_than(n)
    return node_hash(_mth(leaf_hashes[:k]), _mth(leaf_hashes[k:]))


def compute_merkle_root(leaves: list[bytes]) -> str:
    return _mth([leaf_hash(x) for x in leaves]).hex()


def _path(m: int, leaf_hashes: list[bytes]) -> list[bytes]:
    n = len(leaf_hashes)
    if n <= 1:
        return []
    k = _largest_power_of_two_less_than(n)
    if m < k:
        return _path(m, leaf_hashes[:k]) + [_mth(leaf_hashes[k:])]
    return _path(m - k, leaf_hashes[k:]) + [_mth(leaf_hashes[:k])]


def inclusion_proof(leaves: list[bytes], index: int) -> list[str]:
    if index < 0 or index >= len(leaves):
        raise IndexError(f"Leaf index {index} out of range for tree size {len(leaves)}")
    lhs = [leaf_hash(x) for x in leaves]
    return [h.hex() for h in _path(index, lhs)]


def verify_inclusion_proof(
    leaf_data: bytes,
    index: int,
    tree_size: int,
    expected_root_hex: str,
    audit_path_hex: list[str],
) -> bool:
    if index < 0 or index >= tree_size or tree_size <= 0:
        return False
    fn = index
    sn = tree_size - 1
    r = leaf_hash(leaf_data)
    for p_hex in audit_path_hex:
        if sn == 0:
            return False
        sibling = bytes.fromhex(p_hex)
        if (fn & 1) == 1 or fn == sn:
            r = node_hash(sibling, r)
            while (fn & 1) == 0 and fn != 0:
                fn >>= 1
                sn >>= 1
        else:
            r = node_hash(r, sibling)
        fn >>= 1
        sn >>= 1
    return sn == 0 and r.hex() == expected_root_hex


def _subproof(m: int, leaf_hashes: list[bytes], complete_subtree: bool) -> list[bytes]:
    n = len(leaf_hashes)
    if m == n:
        return [] if complete_subtree else [_mth(leaf_hashes)]
    k = _largest_power_of_two_less_than(n)
    if m <= k:
        return _subproof(m, leaf_hashes[:k], complete_subtree) + [_mth(leaf_hashes[k:])]
    return _subproof(m - k, leaf_hashes[k:], False) + [_mth(leaf_hashes[:k])]


def consistency_proof(leaves: list[bytes], first_size: int, second_size: int | None = None) -> list[str]:
    n = len(leaves) if second_size is None else second_size
    if first_size < 0 or n < first_size or n > len(leaves):
        raise ValueError(f"Invalid sizes for consistency proof: first={first_size}, second={n}")
    if first_size == 0 or first_size == n:
        return []
    lhs = [leaf_hash(x) for x in leaves[:n]]
    return [h.hex() for h in _subproof(first_size, lhs, True)]


def verify_consistency_proof(
    first_size: int,
    second_size: int,
    first_root_hex: str,
    second_root_hex: str,
    proof_hex: list[str],
) -> bool:
    if first_size < 0 or second_size < first_size:
        return False
    if first_size == 0:
        return len(proof_hex) == 0
    if first_size == second_size:
        return first_root_hex == second_root_hex and len(proof_hex) == 0
    if not proof_hex:
        return False

    proof = [bytes.fromhex(h) for h in proof_hex]
    # If first_size is an exact power of 2, first_root is the first subtree hash
    if (first_size & (first_size - 1)) == 0:
        proof = [bytes.fromhex(first_root_hex)] + proof

    fn = first_size - 1
    sn = second_size - 1
    while (fn & 1) == 1:
        fn >>= 1
        sn >>= 1

    fr = proof[0]
    sr = proof[0]
    for c in proof[1:]:
        if sn == 0:
            return False
        if (fn & 1) == 1 or fn == sn:
            fr = node_hash(c, fr)
            sr = node_hash(c, sr)
            while (fn & 1) == 0 and fn != 0:
                fn >>= 1
                sn >>= 1
        else:
            sr = node_hash(sr, c)
        fn >>= 1
        sn >>= 1

    return sn == 0 and fr.hex() == first_root_hex and sr.hex() == second_root_hex


def format_c2sp_checkpoint(origin: str, tree_size: int, root_hex: str) -> str:
    root_b64 = base64.b64encode(bytes.fromhex(root_hex)).decode("ascii")
    return f"{origin}\n{tree_size}\n{root_b64}\n"
