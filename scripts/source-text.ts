/**
 * The text of every quoted string and template literal in TypeScript source, with comments
 * skipped and `${…}` parts blanked. A small scanner rather than a parser: it does not
 * understand regular expression literals, which is enough for the e2e files.
 */
export function stringLiterals(source: string): string[] {
  const literals: string[] = []
  let i = 0
  while (i < source.length) {
    const char = source[i]
    if (char === '/' && source[i + 1] === '/') {
      const end = source.indexOf('\n', i)
      i = end === -1 ? source.length : end
    } else if (char === '/' && source[i + 1] === '*') {
      const end = source.indexOf('*/', i + 2)
      i = end === -1 ? source.length : end + 2
    } else if (char === "'" || char === '"' || char === '`') {
      let text = ''
      i++
      while (i < source.length && source[i] !== char) {
        if (source[i] === '\\') {
          text += source[i + 1] ?? ''
          i += 2
        } else if (char === '`' && source[i] === '$' && source[i + 1] === '{') {
          let depth = 1
          for (i += 2; i < source.length && depth > 0; i++) {
            if (source[i] === '{') depth++
            else if (source[i] === '}') depth--
          }
          text += ' '
        } else {
          text += source[i++]
        }
      }
      literals.push(text)
      i++
    } else {
      i++
    }
  }
  return literals
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')

/**
 * What `source` writes out about these places in its strings: names (as whole words, from
 * four letters up) and the number of places. Code such as `Page` or a `390` viewport width
 * doesn't count, so a weekly refresh can't trip over it by chance.
 */
export function placesWrittenIn(source: string, places: readonly { name: string }[]) {
  const literals = stringLiterals(source)
  const has = (pattern: RegExp) => literals.some((text) => pattern.test(text))
  return {
    names: places
      .map(({ name }) => name)
      .filter((name) => name.length >= 4 && has(new RegExp(`(?<![\\p{L}\\p{N}])${escape(name)}(?![\\p{L}\\p{N}])`, 'u'))),
    count: has(new RegExp(`(?<![\\w.:])${places.length}(?![\\w.:])`)),
  }
}
