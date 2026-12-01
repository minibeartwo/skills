#!/usr/bin/env python3
"""核对 Git 工作树、测试记录与反重力审核过的交付稿。"""

import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys


OPTIONS = (
    ("worktree", "候选 Git 工作树"),
    ("approved-tests", "约定的测试清单"),
    ("test-report", "实际测试记录"),
    ("draft", "待交付稿件"),
    ("review", "反重力最终审核回报"),
)


class ChineseArgumentParser(argparse.ArgumentParser):
    """提供简体中文的命令行帮助与参数提示。"""

    def format_help(self):
        rows = [self.description, "", f"运行 {self.prog} 时请提供以下路径参数。", ""]
        rows.extend(f"  --{name} <路径>  {description}" for name, description in OPTIONS)
        rows.append("  -h, --help       显示帮助并退出")
        return "\n".join(rows) + "\n"

    def error(self, _message):
        self.print_help(sys.stderr)
        self.exit(2, "\n命令行参数有误，请核对必填参数和参数格式。\n")


class UnverifiedDelivery(Exception):
    """缺少交付条件，或交付记录不一致。"""


def read_json(path):
    try:
        return json.loads(path.read_text(encoding="utf-8-sig"))
    except json.JSONDecodeError as exc:
        raise UnverifiedDelivery(
            f"{path.name} 的 JSON 格式有误，位置为第 {exc.lineno} 行第 {exc.colno} 列。"
        ) from exc
    except (OSError, UnicodeError) as exc:
        raise UnverifiedDelivery(f"无法读取 {path.name}，请确认文件存在且使用 UTF-8 编码。") from exc


def git(worktree, *args):
    try:
        result = subprocess.run(
            ["git", "-C", str(worktree), *args],
            capture_output=True,
            check=True,
        )
    except (OSError, subprocess.CalledProcessError) as exc:
        raise UnverifiedDelivery(f"在工作树 {worktree} 中执行 Git 命令失败（{' '.join(args)}）。") from exc
    return result.stdout


def same_identifier(recorded, expected):
    return isinstance(recorded, str) and recorded.lower() == expected.lower()


def verify_tests(approved, report, commit):
    if not isinstance(approved, list) or any(
        not isinstance(command, str) or not command.strip() for command in approved
    ):
        raise UnverifiedDelivery("约定的测试清单必须是由命令组成的 JSON 数组。")
    if not isinstance(report, dict) or not same_identifier(report.get("commit"), commit):
        raise UnverifiedDelivery("测试记录未对应当前提交。")

    results = report.get("results")
    if not isinstance(results, list) or len(results) != len(approved):
        raise UnverifiedDelivery("实际测试记录未覆盖约定的测试清单。")

    for number, (command, result) in enumerate(zip(approved, results), start=1):
        if not isinstance(result, dict) or result.get("command") != command:
            raise UnverifiedDelivery(f"第 {number} 条测试与约定的命令不一致。")
        exit_code = result.get("exit_code")
        if type(exit_code) is not int or exit_code != 0:
            raise UnverifiedDelivery(f"第 {number} 条测试没有成功退出，退出码应为整数 0。")


def verify_review(review, commit, draft_hash):
    if not isinstance(review, dict) or not same_identifier(review.get("commit"), commit):
        raise UnverifiedDelivery("反重力的审核结论未对应当前提交。")
    if not same_identifier(review.get("draft_sha256"), draft_hash):
        raise UnverifiedDelivery("当前交付稿与反重力审核过的版本不一致。")

    defensive = review.get("defensive_excess")
    expected = review.get("meets_expectations")
    if type(defensive) is not bool or type(expected) is not bool:
        raise UnverifiedDelivery("反重力的两项判断都必须使用布尔值。")
    verdict = "pass" if not defensive and expected else "revise"
    if review.get("verdict") != verdict:
        raise UnverifiedDelivery("反重力的总判定与两项判断不一致。")
    if verdict != "pass":
        raise UnverifiedDelivery("反重力已将本次交付退回修改。")


def main():
    parser = ChineseArgumentParser(description=__doc__)
    for name, _description in OPTIONS:
        parser.add_argument(f"--{name}", type=Path, required=True)
    args = parser.parse_args()

    try:
        commit = git(args.worktree, "rev-parse", "--verify", "HEAD^{commit}").decode().strip()
        if git(args.worktree, "status", "--porcelain=v1", "--untracked-files=all"):
            raise UnverifiedDelivery("候选工作树中存在未提交的改动。")
        approved = read_json(args.approved_tests)
        verify_tests(approved, read_json(args.test_report), commit)
        draft_hash = hashlib.sha256(args.draft.read_bytes()).hexdigest()
        verify_review(read_json(args.review), commit, draft_hash)
    except UnverifiedDelivery as exc:
        print(f"【交付未通过】{exc}", file=sys.stderr)
        return 1
    except OSError:
        print(f"【交付未通过】无法读取交付稿 {args.draft.name}。", file=sys.stderr)
        return 1

    print(json.dumps({"verdict": "pass", "commit": commit, "tests_checked": len(approved)}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
