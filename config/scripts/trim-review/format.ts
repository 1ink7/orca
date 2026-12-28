import { formatEditorText } from '../../../src/main/editor/format-editor-text'
import * as fs from 'node:fs'
import * as os from 'node:os'
const d = fs.mkdtempSync(os.tmpdir() + '/fmt-')
fs.writeFileSync(d + '/a.ts', 'x')
const store = {
  getRepos: () => [
    {
      id: 'r',
      path: d,
      executionHostId: 'local',
      editorFormatter: {
        command: process.platform === 'win32' ? 'more' : 'cat',
        include: ['**/*.ts']
      }
    }
  ]
} as any
formatEditorText(
  store,
  { path: d + '/a.ts', executionHostId: 'local', worktree: { path: d, repoId: 'r' } } as any,
  'let a = 1\n'
)
  .then(
    (r) => console.log('RESULT', JSON.stringify(r)),
    (e) => console.log('FAILED', e.code, e.message)
  )
  .finally(() => fs.rmSync(d, { recursive: true }))
