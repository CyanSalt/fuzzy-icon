import type { MatchOptions, SketchIndex } from 'sketch-svg-match'
import { match } from 'sketch-svg-match'
import type { MaskOptions } from './query'
import { getMatchQuery } from './query'

export { createIndex } from 'sketch-svg-match'

export type { MaskOptions }
export { getMatchQuery }

export interface Options extends MaskOptions {
  matchOptions?: MatchOptions,
}

export async function matchBlob(
  index: SketchIndex | readonly SketchIndex[],
  blob: Blob,
  { mode, matchOptions }: Options = {},
) {
  const query = await getMatchQuery(blob, { mode })
  return match(index, query, matchOptions)
}
