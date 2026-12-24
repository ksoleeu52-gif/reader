// Publishes dist/ to the gh-pages branch without touching the working tree.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const root = path.join(import.meta.dirname, '..');
const dist = path.join(root, 'dist');
if (!fs.existsSync(path.join(dist, 'sw.js'))) throw new Error('Run npm run build first');
const env = { ...process.env, GIT_INDEX_FILE: path.join(root, '.git/index-pages') };
const git = (args, o = {}) => execFileSync('git', args, { cwd: root, env, encoding: 'utf8', maxBuffer: 1e8, ...o }).trim();
fs.rmSync(env.GIT_INDEX_FILE, { force: true });
git(['--work-tree', dist, 'add', '-A', '-f', '.'], { stdio: 'pipe' });
const tree = git(['write-tree']);
let parent = [];
try { parent = ['-p', git(['rev-parse', '--verify', '-q', 'refs/heads/gh-pages'])]; } catch { /* first deploy */ }
const commit = git(['commit-tree', tree, ...parent, '-m', 'Publish ' + git(['rev-parse', '--short', 'HEAD']) + '\n\nCo-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>']);
git(['update-ref', 'refs/heads/gh-pages', commit]);
if (!process.argv.includes('--local')) git(['push', 'origin', 'gh-pages'], { stdio: 'inherit' });
console.log('gh-pages is at', commit.slice(0, 8));
