/* oxlint-disable */
import path from 'node:path'
const t = (n, f) => {
  try {
    console.log(n, 'OK', String(f()))
  } catch (e) {
    console.log(n, 'THROW', e.code, e.message.slice(0, 60))
  }
}
t('Temporal', () => Temporal.Now.instant())
t('matchesGlob', () => path.matchesGlob('a/b.ts', '**/*.ts'))
t('Bun.semver', () => Bun.semver.satisfies('1.0.0', '^1'))
t('Segmenter', () => [...new Intl.Segmenter().segment('ab')].length)
