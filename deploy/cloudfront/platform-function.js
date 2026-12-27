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
 * 总是覆盖客户端自己带来的同名头，防止伪造。
 *
 * 缓存策略：缓存键带 x-header-platform（只有 pc / m 两个值）；x-header-bot 不要放进缓存键。
 */
var TABLET_UA = /iPad|Tablet|PlayBook|Silk|Kindle/i
var MOBILE_UA = /Mobi|iPhone|iPod|Android.+Mobile|Windows Phone|IEMobile|Opera Mini|BlackBerry/i
var BOT_UA = /bot|crawler|spider|crawling|slurp|bingpreview|facebookexternalhit|embedly|quora link preview|whatsapp|telegrambot|lighthouse|headlesschrome/i

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- 由 CloudFront 运行时调用
function handler(event) {
  var request = event.request
  var headers = request.headers
  var ua = headers['user-agent'] ? headers['user-agent'].value : ''
  var platform = !TABLET_UA.test(ua) && MOBILE_UA.test(ua) ? 'm' : 'pc'
  headers['x-header-platform'] = { value: platform }

  if (BOT_UA.test(ua)) {
    headers['x-header-bot'] = { value: 'true' }
  } else {
    delete headers['x-header-bot']
  }
  return request
}
