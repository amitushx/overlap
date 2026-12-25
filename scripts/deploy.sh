#!/bin/sh
# Publishes dist/ as the only commit on the gh-pages branch, which GitHub Pages serves.
set -eu
cd "$(dirname "$0")/.."
remote=$(git remote get-url origin)
name=$(git config user.name)
email=$(git config user.email)
source=$(git rev-parse --short HEAD)

site=$(mktemp -d)
trap 'rm -rf "$site"' EXIT
cp -R dist/. "$site"
touch "$site/.nojekyll"
cd "$site"
git init -q -b gh-pages
git add -A
git -c user.name="$name" -c user.email="$email" commit -q -m "Deploy $source"
git -c credential.helper= -c credential.helper='!gh auth git-credential' push -q --force "$remote" gh-pages
