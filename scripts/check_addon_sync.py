#!/usr/bin/env python3
"""Kiểm tra hai cây addon (thư mục gốc và addons/) có giống nhau không.

Quy ước của dự án (docs/PARALLEL_DEVELOPMENT.md): mỗi module tồn tại ở <module>/ và addons/<module>/,
mọi thay đổi phải áp dụng cho cả hai trong cùng một commit. Script này bắt trường hợp quên.

Chỉ dùng thư viện chuẩn của Python 3. Chạy từ bất kỳ thư mục nào:

    python3 -I scripts/check_addon_sync.py            # so sánh file trong thư mục làm việc
    python3 -I scripts/check_addon_sync.py --staged   # so sánh nội dung đã `git add` (dùng cho pre-commit)
    python3 -I scripts/check_addon_sync.py --claude-hook   # đọc JSON của Claude Code hook từ stdin

Mã thoát: 0 = khớp (hoặc không phải lệnh commit), 1 = lệch, 2 = lệch và đang chặn (chỉ ở --claude-hook).
Đặt SKIP_ADDON_SYNC=1 để bỏ qua kiểm tra. Với git: `git commit --no-verify`.
"""
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ADDONS = "addons"
IGNORED_DIRS = {"__pycache__"}
IGNORED_SUFFIXES = (".pyc", ".pyo")
IGNORED_NAMES = {".DS_Store"}
MAX_LINES_PER_MODULE = 15

# `git [-c k=v | --opt]... commit`, đứng đầu lệnh hoặc sau ; & | ( xuống dòng
GIT_COMMIT_RE = re.compile(r"(?:^|[;&|(]\s*|\n\s*)git(?:\s+-[cC]\s+\S+|\s+--?\S+)*\s+commit\b")
# commit có cờ -a / --all (stage luôn file đã theo dõi), chỉ xét trong cùng một dòng lệnh
COMMIT_ALL_RE = re.compile(r"\bcommit\b[^;&|\n]*\s(?:-[a-zA-Z]*a[a-zA-Z]*|--all)\b")
# cùng một lệnh có `git add`: lúc hook chạy `git add` chưa thực thi nên index chưa phản ánh, phải xét thư mục làm việc
GIT_ADD_RE = re.compile(r"(?:^|[;&|(]\s*|\n\s*)git(?:\s+-[cC]\s+\S+|\s+--?\S+)*\s+add\b")


def _skip(name):
    return name in IGNORED_NAMES or name.endswith(IGNORED_SUFFIXES)


def worktree_files(base):
    """{đường dẫn tương đối: nội dung bytes} của một thư mục module."""
    files = {}
    for dirpath, dirnames, filenames in os.walk(base):
        dirnames[:] = [d for d in dirnames if d not in IGNORED_DIRS]
        for name in filenames:
            if _skip(name):
                continue
            full = os.path.join(dirpath, name)
            try:
                with open(full, "rb") as fh:
                    files[os.path.relpath(full, base)] = fh.read()
            except OSError as exc:  # symlink hỏng, v.v.
                files[os.path.relpath(full, base)] = ("<unreadable: %s>" % exc).encode()
    return files


def modules_in_worktree():
    mods = set()
    for base in (ROOT, os.path.join(ROOT, ADDONS)):
        if not os.path.isdir(base):
            continue
        for name in os.listdir(base):
            if os.path.isfile(os.path.join(base, name, "__manifest__.py")):
                mods.add(name)
    return mods


def compare_worktree():
    """Trả về {module: [dòng mô tả lệch]} (chỉ module có lệch)."""
    problems = {}
    for mod in sorted(modules_in_worktree()):
        root_dir, add_dir = os.path.join(ROOT, mod), os.path.join(ROOT, ADDONS, mod)
        if not os.path.isdir(root_dir):
            problems[mod] = ["thiếu bản ở thư mục gốc: %s/" % mod]
            continue
        if not os.path.isdir(add_dir):
            problems[mod] = ["thiếu bản ở addons/: %s/%s/" % (ADDONS, mod)]
            continue
        a, b = worktree_files(root_dir), worktree_files(add_dir)
        problems_mod = diff_maps(mod, a, b)
        if problems_mod:
            problems[mod] = problems_mod
    return problems


def index_blobs():
    """{đường dẫn: sha của blob} từ git index."""
    out = subprocess.run(["git", "ls-files", "-s", "-z"], cwd=ROOT, capture_output=True, check=True).stdout
    blobs = {}
    for entry in out.split(b"\0"):
        if not entry:
            continue
        meta, _, path = entry.partition(b"\t")
        parts = meta.split()
        if len(parts) == 3 and parts[2] == b"0":  # stage 0 = không xung đột
            blobs[path.decode("utf-8", "surrogateescape")] = parts[1].decode()
    return blobs


def compare_staged():
    blobs = index_blobs()

    def module_files(prefix):
        res = {}
        for path, sha in blobs.items():
            if path.startswith(prefix):
                rel = path[len(prefix):]
                parts = rel.split("/")
                if any(p in IGNORED_DIRS for p in parts) or _skip(parts[-1]):
                    continue
                res[rel] = sha
        return res

    mods = set()
    for path in blobs:
        parts = path.split("/")
        if len(parts) == 2 and parts[1] == "__manifest__.py" and parts[0] != ADDONS:
            mods.add(parts[0])
        if len(parts) == 3 and parts[0] == ADDONS and parts[2] == "__manifest__.py":
            mods.add(parts[1])
    problems = {}
    for mod in sorted(mods):
        a, b = module_files(mod + "/"), module_files("%s/%s/" % (ADDONS, mod))
        if not a:
            problems[mod] = ["thiếu bản ở thư mục gốc: %s/" % mod]
        elif not b:
            problems[mod] = ["thiếu bản ở addons/: %s/%s/" % (ADDONS, mod)]
        else:
            diff = diff_maps(mod, a, b)
            if diff:
                problems[mod] = diff
    return problems


def diff_maps(mod, root_map, addons_map):
    lines = []
    for rel in sorted(set(root_map) | set(addons_map)):
        if rel not in addons_map:
            lines.append("chỉ có ở gốc:    %s/%s" % (mod, rel))
        elif rel not in root_map:
            lines.append("chỉ có ở addons/: %s/%s/%s" % (ADDONS, mod, rel))
        elif root_map[rel] != addons_map[rel]:
            lines.append("nội dung khác:   %s/%s" % (mod, rel))
    return lines


def report(problems, mode_label):
    total = sum(len(v) for v in problems.values())
    out = ["Hai cây addon (gốc và %s/) đang lệch nhau (%s): %d file, %d module." % (ADDONS, mode_label, total, len(problems))]
    for mod, lines in problems.items():
        out.append("  [%s]" % mod)
        for line in lines[:MAX_LINES_PER_MODULE]:
            out.append("    " + line)
        if len(lines) > MAX_LINES_PER_MODULE:
            out.append("    ... và %d file nữa" % (len(lines) - MAX_LINES_PER_MODULE))
    out.append("Sửa: chép file đã đổi sang bản còn lại (quy ước: sửa addons/ trước, chép sang gốc), rồi `git add` lại.")
    out.append("Xem docs/PARALLEL_DEVELOPMENT.md. Bỏ qua có chủ ý: SKIP_ADDON_SYNC=1 hoặc `git commit --no-verify`.")
    return "\n".join(out)


def run_check(staged):
    try:
        problems = compare_staged() if staged else compare_worktree()
    except (subprocess.CalledProcessError, FileNotFoundError) as exc:
        return None, "Không chạy được kiểm tra (%s); bỏ qua." % exc
    return problems, None


def claude_hook():
    """PreToolUse(Bash): chặn `git commit` khi hai cây addon lệch. Lỗi hạ tầng thì KHÔNG chặn."""
    if os.environ.get("SKIP_ADDON_SYNC") == "1":
        return 0
    try:
        payload = json.load(sys.stdin)
        command = payload.get("tool_input", {}).get("command", "") or ""
    except (ValueError, AttributeError):
        return 0
    if not GIT_COMMIT_RE.search(command):
        return 0
    staged = not (COMMIT_ALL_RE.search(command) or GIT_ADD_RE.search(command))
    problems, error = run_check(staged)
    if error:
        sys.stderr.write(error + "\n")
        return 0
    if not problems:
        return 0
    sys.stderr.write("Đã chặn `git commit`. " + report(problems, "đã stage" if staged else "thư mục làm việc") + "\n")
    return 2


def main(argv):
    if "--claude-hook" in argv:
        return claude_hook()
    if os.environ.get("SKIP_ADDON_SYNC") == "1":
        print("SKIP_ADDON_SYNC=1: bỏ qua kiểm tra hai cây addon.")
        return 0
    staged = "--staged" in argv
    problems, error = run_check(staged)
    if error:
        sys.stderr.write(error + "\n")
        return 0
    if problems:
        sys.stderr.write(report(problems, "đã stage" if staged else "thư mục làm việc") + "\n")
        return 1
    print("OK: %d module khớp nhau giữa gốc và %s/." % (len(modules_in_worktree()), ADDONS))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
