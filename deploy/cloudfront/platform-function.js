/**
 * CloudFront Function 参考实现（运行时 cloudfront-js-2.0，事件类型 viewer request）
 *
 * 线上已有一个 CloudFront Function 在写这些头，这个文件用来：
 *   1. 对照线上函数，确认头名称和取值规则与项目一致
 *   2. 跑 pnpm check:platform，保证 CDN 和项目（src/lib/platform.ts）判断结果相同
 *
 * 写入的请求头：
 *   x-header-platform: pc | m   按 User-Agent 判断：手机 m，电脑和平板 pc，默认 pc
 *   x-header-bot:      true     爬虫才写
 *   x-store-id:        us-en-usd 等有限组合，来自 VEVOR Cookie；缺失或无效时按 Host 默认值
 * 总是覆盖客户端自己带来的同名头，防止伪造缓存维度。
 *
 * 缓存策略：缓存键带 x-header-platform 和 x-store-id；不要把原始 Cookie 或 x-header-bot 放进缓存键。
 * STORE_VARIANTS 和 HOST_DEFAULTS 需要覆盖线上实际支持的国家、语言、币种组合。
 */
var TABLET_UA = /iPad|Tablet|PlayBook|Silk|Kindle/i
var MOBILE_UA = /Mobi|iPhone|iPod|Android.+Mobile|Windows Phone|IEMobile|Opera Mini|BlackBerry/i
var BOT_UA = /bot|crawler|spider|crawling|slurp|bingpreview|facebookexternalhit|embedly|quora link preview|whatsapp|telegrambot|lighthouse|headlesschrome/i

// 站点默认值。生产中请按实际 CloudFront Alternate Domain Names 补全。
var HOST_DEFAULTS = {
  'vevor.com': { country: 'US', lang: 'en', currency: 'USD', id: 'us-en-usd' },
  'www.vevor.com': { country: 'US', lang: 'en', currency: 'USD', id: 'us-en-usd' },
  'vevor.ca': { country: 'CA', lang: 'en', currency: 'CAD', id: 'ca-en-cad' },
  'www.vevor.ca': { country: 'CA', lang: 'en', currency: 'CAD', id: 'ca-en-cad' },
  'vevor.co.uk': { country: 'GB', lang: 'en', currency: 'GBP', id: 'gb-en-gbp' },
  'www.vevor.co.uk': { country: 'GB', lang: 'en', currency: 'GBP', id: 'gb-en-gbp' },
  'vevor.de': { country: 'DE', lang: 'de', currency: 'EUR', id: 'de-de-eur' },
  'www.vevor.de': { country: 'DE', lang: 'de', currency: 'EUR', id: 'de-de-eur' },
  'vevor.fr': { country: 'FR', lang: 'fr', currency: 'EUR', id: 'fr-fr-eur' },
  'www.vevor.fr': { country: 'FR', lang: 'fr', currency: 'EUR', id: 'fr-fr-eur' },
}

var COUNTRY_DEFAULTS = {
  US: { lang: 'en', currency: 'USD' },
  CA: { lang: 'en', currency: 'CAD' },
  GB: { lang: 'en', currency: 'GBP' },
  DE: { lang: 'de', currency: 'EUR' },
  FR: { lang: 'fr', currency: 'EUR' },
}

// 只允许明确登记的组合，避免任意 Cookie 值制造大量 CDN 缓存变体。
// 这是当前参考清单。线上选择器支持的其他组合要在这里逐项加入。
var STORE_VARIANTS = {
  'US|en|USD': 'us-en-usd',
  'CA|en|CAD': 'ca-en-cad',
  'GB|en|GBP': 'gb-en-gbp',
  'DE|de|EUR': 'de-de-eur',
  'FR|fr|EUR': 'fr-fr-eur',
}

function cookieValue(request, name) {
  var cookie = request.cookies && request.cookies[name]
  return cookie && typeof cookie.value === 'string' ? cookie.value.trim() : ''
}

function hostDefault(request) {
  var host = request.headers.host ? request.headers.host.value.toLowerCase() : ''
  host = host.replace(/:\d+$/, '')
  return Object.prototype.hasOwnProperty.call(HOST_DEFAULTS, host)
    ? HOST_DEFAULTS[host]
    : HOST_DEFAULTS['www.vevor.com']
}

function resolveStoreId(request) {
  var fallback = hostDefault(request)
  var country = cookieValue(request, 'vevor_countryCode').toUpperCase()
  var lang = cookieValue(request, 'vevor_lang').toLowerCase()
  var currency = cookieValue(request, 'vevor_currencyCode').toUpperCase()

  // Some storefront configurations use UK while ISO country codes use GB.
  if (country === 'UK') country = 'GB'

  country = country || fallback.country
  if (!Object.prototype.hasOwnProperty.call(COUNTRY_DEFAULTS, country)) country = fallback.country
  var countryDefaults = COUNTRY_DEFAULTS[country]
  lang = lang || fallback.lang
  currency = currency || fallback.currency
  // If only the country cookie is present, use that market's default locale and currency.
  if (!cookieValue(request, 'vevor_lang')) lang = countryDefaults.lang
  if (!cookieValue(request, 'vevor_currencyCode')) currency = countryDefaults.currency

  var key = country + '|' + lang + '|' + currency
  return Object.prototype.hasOwnProperty.call(STORE_VARIANTS, key) ? STORE_VARIANTS[key] : fallback.id
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- 由 CloudFront 运行时调用
function handler(event) {
  var request = event.request
  var headers = request.headers
  var ua = headers['user-agent'] ? headers['user-agent'].value : ''
  var platform = !TABLET_UA.test(ua) && MOBILE_UA.test(ua) ? 'm' : 'pc'
  headers['x-header-platform'] = { value: platform }
  headers['x-store-id'] = { value: resolveStoreId(request) }

  if (BOT_UA.test(ua)) {
    headers['x-header-bot'] = { value: 'true' }
  } else {
    delete headers['x-header-bot']
  }
  return request
}
