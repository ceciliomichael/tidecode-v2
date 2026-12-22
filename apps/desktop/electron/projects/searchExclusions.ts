const excluded = new Set(['.git', '.hg', '.svn', 'node_modules', '.pnpm-store', 'dist', 'build', 'coverage', '.next'])
export const excludedSearchDirectory = (name: string) => excluded.has(name.toLowerCase())
