#!/usr/bin/env bash
# Keep the zh-cn fork in step with the newest upstream release tag.
#
#   scripts/zh-update.sh check    # print current/latest, exit 10 when up to date
#   scripts/zh-update.sh merge    # fetch + merge the newest tag (stops on conflicts)
#   scripts/zh-update.sh finish   # install, verify, rebuild the binaries
#
# The merge stage never resolves conflicts itself: it leaves the index for the
# operator (or the scheduled agent) to settle, then finish stage runs the
# coverage gate before rebuilding.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

export PATH="$HOME/.bun/bin:$HOME/.cargo/bin:/opt/homebrew/bin:$PATH"

current_version() {
	python3 - <<'PY'
import json
print(json.load(open("packages/coding-agent/package.json"))["version"])
PY
}

latest_tag() {
	git ls-remote --tags origin 2>/dev/null |
		awk '{print $2}' |
		sed 's#refs/tags/##' |
		grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' |
		sort -V |
		tail -1
}

fetch_tags() {
	git fetch origin --tags --prune --force >/dev/null 2>&1 || {
		echo "无法访问上游仓库 origin，请检查网络。" >&2
		exit 1
	}
}

cmd_check() {
	fetch_tags
	local current latest
	current="$(current_version)"
	latest="$(latest_tag)"
	if [[ -z "$latest" ]]; then
		echo "未找到上游发布标签。" >&2
		exit 1
	fi
	latest="${latest#v}"
	echo "当前版本：$current"
	echo "上游最新：$latest"
	if [[ "$current" == "$latest" ]] && git merge-base --is-ancestor "v$latest" HEAD; then
		echo "已是最新，无需更新。"
		exit 10
	fi
	if [[ "$current" != "$latest" ]]; then
		echo "有新版本：$current → $latest"
	else
		echo "同一版本 tag 已重新发布，需要重新合并。"
	fi
	exit 0
}

cmd_merge() {
	if [[ -f .git/MERGE_HEAD ]]; then
		echo "检测到未完成的合并（.git/MERGE_HEAD 存在）。" >&2
		echo "先解决冲突并提交，或运行 git merge --abort 后重试。" >&2
		exit 3
	fi
	if [[ -n "$(git status --porcelain)" ]]; then
		echo "工作区有未提交改动，先处理后再同步：" >&2
		git status --short >&2
		exit 4
	fi
	fetch_tags
	local current latest tag
	current="$(current_version)"
	latest="$(latest_tag)"
	tag="v${latest#v}"
	if [[ "$current" == "${latest#v}" ]] && git merge-base --is-ancestor "$tag" HEAD; then
		echo "已是最新（${current}），无需合并。"
		exit 10
	fi

	local backup="zh-cn-backup-$(date +%Y%m%d-%H%M%S)"
	git branch "$backup"
	echo "已创建备份分支：$backup"

	set +e
	git merge --no-ff --no-commit "$tag"
	local merge_status=$?
	set -e

	if [[ $merge_status -ne 0 ]]; then
		echo
		echo "合并停在冲突处。冲突文件："
		git diff --name-only --diff-filter=U
		echo
		echo "解决冲突并 git add 后，继续翻译，再运行：scripts/zh-update.sh finish"
		exit 2
	fi

	echo
	echo "已合并 ${tag}（尚未提交）。下一步："
	echo "  1. bun scripts/i18n/extract-ui-strings.ts --check  （在 packages/coding-agent 下）"
	echo "  2. 翻译 src/i18n/untranslated.txt 里的新条目"
	echo "  3. scripts/zh-update.sh finish"
}

cmd_finish() {
	local version
	version="$(current_version)"
	echo "== 安装依赖 =="
	bun install

	echo "== 汉化覆盖率 =="
	(
		cd packages/coding-agent
		bun scripts/i18n/extract-ui-strings.ts --check
	)
	if grep -q '[^[:space:]]' packages/coding-agent/src/i18n/untranslated.txt 2>/dev/null; then
		echo
		echo "仍有未翻译条目，先补齐再运行 finish：" >&2
		cat packages/coding-agent/src/i18n/untranslated.txt >&2
		exit 3
	fi

	echo "== 类型检查 =="
	(
		cd packages/coding-agent
		bun check --no-script -p tsconfig.json
		bun test test/i18n/render.test.tsx test/model-hub.test.ts test/model-picker.test.ts
	)

	echo "== 重建原生插件（${version}）=="
	bun run build:native

	echo "== 构建 macOS 二进制 =="
	(
		cd packages/coding-agent
		bun run build
	)

	if [[ "${ZH_BUILD_WINDOWS:-0}" == "1" ]]; then
		echo "== 构建 Windows 二进制 =="
		if fetch_win_natives "$version"; then
			(
				cd packages/coding-agent
				CROSS_TARGET=win32-x64 bun run build
				CROSS_TARGET=win32-arm64 bun run build
			)
		else
			echo "上游尚未发布 $version 的 Windows 原生插件，已跳过 Windows 构建。" >&2
		fi
	fi

	echo
	echo "构建完成：packages/coding-agent/dist/omp（${version}）"
	echo "记得提交：git commit -am \"chore: 同步上游 v$version 并补全汉化\""
}

fetch_win_natives() {
	local version="$1"
	local tmp
	tmp="$(mktemp -d)"
	for arch in x64 arm64; do
		local pkg="@oh-my-pi/pi-natives-win32-$arch"
		local url="https://registry.npmjs.org/$pkg/-/pi-natives-win32-$arch-$version.tgz"
		echo "获取 $pkg@$version …"
		if ! curl -fsSL -o "$tmp/$arch.tgz" "$url"; then
			rm -rf "$tmp"
			return 1
		fi
		tar -xzf "$tmp/$arch.tgz" -C "$tmp"
		cp "$tmp/package/pi_natives.win32-$arch.node" "packages/natives/native/"
	done
	rm -rf "$tmp"
}

case "${1:-}" in
	check) cmd_check ;;
	merge) cmd_merge ;;
	finish) cmd_finish ;;
	*)
		echo "用法：$0 {check|merge|finish}" >&2
		exit 64
		;;
esac
