import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { dataPath } from '../../../utils/data-dir'

// A past month's rates never change, so once fetched they are kept. The current month is
// fetched afresh, because its later days are still being published.
const CACHE_DIR = 'rates'

export default defineEventHandler(async (event) => {
  const year = getRouterParam(event, 'year') ?? ''
  const month = getRouterParam(event, 'month') ?? ''
  if (!/^\d{4}$/.test(year) || !/^(0[1-9]|1[0-2])$/.test(month)) {
    throw createError({ statusCode: 400, statusMessage: 'Not a year and month' })
  }

  const { exchangeRateBaseUrl, exchangeRateKey } = useRuntimeConfig()
  if (!exchangeRateKey) {
    throw createError({ statusCode: 503, statusMessage: 'No exchange rate key configured' })
  }

  const now = new Date()
  const isPast = Number(year) < now.getFullYear()
    || (Number(year) === now.getFullYear() && Number(month) < now.getMonth() + 1)
  const cached = join(dataPath(CACHE_DIR), `${year}-${month}.json`)

  if (isPast) {
    try {
      return JSON.parse(await readFile(cached, 'utf8'))
    } catch {
      /* not fetched yet */
    }
  }

  const url = new URL(`${exchangeRateBaseUrl}/${year}/${month}`)
  url.searchParams.set('key', exchangeRateKey)

  let rates: unknown
  try {
    rates = await $fetch(url.toString())
  } catch (cause) {
    throw createError({
      statusCode: 502,
      statusMessage: 'The exchange rate service did not answer',
      cause,
    })
  }

  if (isPast) {
    await mkdir(dataPath(CACHE_DIR), { recursive: true })
    await writeFile(cached, JSON.stringify(rates), 'utf8')
  }
  return rates
})
