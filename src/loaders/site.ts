import type { Metadata } from 'next'

/** 两端共用的站点级 metadata（app/pc/layout.tsx、app/m/layout.tsx 都用它） */
export const siteMetadata: Metadata = {
  title: { default: 'VEVOR', template: '%s | VEVOR' },
}
