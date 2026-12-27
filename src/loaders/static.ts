import type { Metadata } from 'next'

/** 静态页面的 metadata：PC、M 必须一致（SEO），所以写在这里两端共用 */
export const loginMetadata: Metadata = { title: 'Sign in' }
export const registerMetadata: Metadata = { title: 'Register' }
export const accountMetadata: Metadata = { title: 'My Account', robots: { index: false } }
export const cartMetadata: Metadata = { title: 'Shopping Cart', robots: { index: false } }
export const checkoutMetadata: Metadata = { title: 'Checkout', robots: { index: false } }
export const uiMetadata: Metadata = { title: 'UI components', robots: { index: false } }
