import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import env from '@next/env';

env.loadEnvConfig(process.cwd());
const root = process.cwd();
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'server-only') {
      return { url: 'data:text/javascript,export default {}', shortCircuit: true };
    }
    if (specifier.startsWith('@/')) {
      return nextResolve(pathToFileURL(`${root}/${specifier.slice(2)}.ts`).href, context);
    }
    if (specifier === './author-work-localization-cache') {
      return nextResolve(new URL('./author-work-localization-cache.ts', context.parentURL).href, context);
    }
    return nextResolve(specifier, context);
  },
});

const { suggestAuthorWorks } = await import('../lib/server/author-works-bibliography.ts');
const authorName = process.argv.slice(2).join(' ') || 'Elizabeth Gaskell';
const result = await suggestAuthorWorks(authorName, process.env.DAY_ATLAS_CHECK_TITLES?.split('|'));
const access = [];
if (process.env.DAY_ATLAS_CHECK_RESOURCES === '1') {
  const { suggestAuthorWorkResources } = await import('../lib/server/author-work-resources.ts');
  for (let index = 0; index < result.works.length; index += 3) {
    access.push(...await Promise.all(result.works.slice(index, index + 3).map((work) => (
      suggestAuthorWorkResources(authorName, work)
    ))));
  }
}
console.log(JSON.stringify({
  authorName,
  authorIds: result.authors.map((author) => author.key),
  diagnostics: result.diagnostics,
  warnings: result.warnings,
  mediumSuggestions: result.mediumSuggestions,
  works: result.works.map((work, index) => ({
    id: work.id,
    openLibraryWorkId: work.openLibraryWorkId,
    title: work.title,
    year: work.year,
    originalTitle: work.originalTitle,
    localizedTitle: work.localizedTitle,
    cover: Boolean(work.cover),
    source: work.source,
    editionCount: work.editionCount,
    authorCount: work.authorCount,
    resources: (access[index]?.resources ?? work.resources ?? []).map((resource) => `${resource.provider}:${resource.kind}`),
    resourceWarnings: access[index]?.warnings,
  })),
}, null, 2));
