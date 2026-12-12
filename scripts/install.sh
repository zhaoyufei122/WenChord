#!/bin/bash
# 在 macOS 或 Linux，从当前源代码目录安装或更新问弦。
# 安装名、启动项和服务与旧程序分开。目录可用 WENCHORD_DIR、WENCHORD_HOME 覆盖。
set -euo pipefail
main() {
  local SRC DIR DATA
  SRC="${WENCHORD_SOURCE:-${VIBE_LEARNING_SOURCE:-$(dirname "${BASH_SOURCE[0]}")/..}}"
  DIR="${WENCHORD_DIR:-${VIBE_LEARNING_DIR:-$HOME/.claude/skills/wenchord}}"
  DATA="${WENCHORD_HOME:-${VIBE_LEARNING_HOME:-${VISUAL_LEARNING_HOME:-}}}"
  if [ -z "$DATA" ]; then
    DATA="$HOME/.wenchord"
    if [ ! -e "$DATA" ] && [ -d "$HOME/.vibe-learning" ]; then DATA="$HOME/.vibe-learning"; fi
  fi
  export WENCHORD_HOME="$DATA"
  NODE_MAJOR=22

  step() { printf '\n▶ %s\n' "$*"; }
  fail() { printf '\n✗ 没装好：%s\n' "$*" >&2; exit 1; }

  OS="$(uname -s)"
  case "$OS" in
    Darwin) PLAT=darwin ;;
    Linux) PLAT=linux ;;
    *) fail "问弦 WenChord 目前只支持 Mac 和 Linux。" ;;
  esac
  # Claude Code 是可选的。记录它的位置，便于桌面启动时找到。
  if ! command -v claude >/dev/null 2>&1; then
    for c in "$HOME/.local/bin/claude" "$HOME/.claude/local/claude" "$HOME/.npm-global/bin/claude" /opt/homebrew/bin/claude /usr/local/bin/claude; do
      if [ -x "$c" ]; then export PATH="$(dirname "$c"):$PATH"; break; fi
    done
  fi
  step "安装问弦 WenChord"
  SRC="$(cd "$SRC" && pwd -P)"
  [ -f "$SRC/src/runtime/environment.mjs" ] && [ -f "$SRC/LICENSE" ] && [ -f "$SRC/src/wenchord.mjs" ] || fail "请选择包含问弦完整代码的文件夹。"
  if [ -e "$DIR" ] && [ ! -f "$DIR/src/runtime/environment.mjs" ] && [ ! -f "$DIR/identity.mjs" ] && [ -n "$(ls -A "$DIR")" ]; then
    fail "$DIR 里有其他文件，已保留原样。请用 WENCHORD_DIR 指定空目录。"
  fi
  mkdir -p "$DIR"
  DIR="$(cd "$DIR" && pwd -P)"
  if [ "$SRC" != "$DIR" ]; then
    case "$DIR/" in "$SRC/"*) fail "安装目录不能放在源代码目录里面。" ;; esac
    # 只安装运行所需文件，避免打包本地笔记、预览目录与 Git 记录。
    (cd "$SRC" && tar -cf - src scripts vendor package.json LICENSE README.md AGENTS.md CLAUDE.md docs/*.md test) | (cd "$DIR" && tar -xf -)
  fi
  # 源码中独立收纳客户端集成，安装后仍在技能根目录提供入口。
  cp "$DIR/scripts/claude/SKILL.md" "$DIR/SKILL.md"
  echo "  程序位置 $DIR"

  # ---------- 3. Node ----------
  step "检查 Node"
  node_ok() { [ -x "$1" ] && [ "$("$1" -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)" -ge 18 ]; }
  NODE=""
  # WENCHORD_NODE_DOWNLOAD=1：测试用，不管有没有 Node 都下载一份
  if [ -z "${WENCHORD_NODE_DOWNLOAD:-${VIBE_LEARNING_NODE_DOWNLOAD:-}}" ]; then
    for n in "$DATA/_node/bin/node" "$(command -v node 2>/dev/null || true)" /opt/homebrew/bin/node /usr/local/bin/node; do
      if [ -z "$NODE" ] && [ -n "$n" ] && node_ok "$n"; then NODE="$n"; fi
    done
  fi
  if [ -z "$NODE" ]; then
    case "$(uname -m)" in arm64|aarch64) ARCH=arm64 ;; x86_64) ARCH=x64 ;; *) fail "不认识这台电脑的芯片：$(uname -m)" ;; esac
    sha256() { if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1"; else shasum -a 256 "$1"; fi | awk '{print $1}'; }
    TMPN="$(mktemp -d)"
    got=""
    # 官方源连不上时，换国内的镜像（内容一样，下面会对校验码）
    for base in "https://nodejs.org/dist/latest-v$NODE_MAJOR.x" "https://npmmirror.com/mirrors/node/latest-v$NODE_MAJOR.x"; do
      echo "  没有合适的 Node，从 $(echo "$base" | cut -d/ -f3) 下载一份（只给 问弦 WenChord 用）"
      sums="$(curl -fsSL --retry 3 --retry-delay 2 --retry-all-errors --max-time 60 "$base/SHASUMS256.txt")" || continue
      file="$(printf '%s\n' "$sums" | awk -v a="$PLAT-$ARCH.tar.gz" '$2 ~ a"$" {print $2; exit}')"
      want="$(printf '%s\n' "$sums" | awk -v f="$file" '$2 == f {print $1; exit}')"
      [ -n "$file" ] && [ -n "$want" ] || continue
      curl -fsSL --retry 3 --retry-delay 2 --retry-all-errors --max-time 900 -o "$TMPN/$file" "$base/$file" || continue
      [ "$(sha256 "$TMPN/$file")" = "$want" ] || { echo "  校验码对不上，换一个源"; continue; }
      got="$TMPN/$file"; break
    done
    [ -n "$got" ] || fail "Node 下载失败，看看网络。也可以自己从 https://nodejs.org 装好 Node，再运行一次。"
    rm -rf "$DATA/_node"; mkdir -p "$DATA/_node"
    tar -xzf "$got" -C "$DATA/_node" --strip-components 1
    rm -rf "$TMPN"
    NODE="$DATA/_node/bin/node"
    node_ok "$NODE" || fail "Node 装上了却运行不了：$NODE"
  fi
  echo "  用这个：${NODE}（$("$NODE" -v)）"

  # ---------- 4. 图标、快捷方式、打开 ----------
  step "做图标，打开首页"
  "$NODE" "$DIR/scripts/shortcuts.mjs"
}

main "$@"
