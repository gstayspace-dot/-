import * as Commerce from './commerce'
import * as Legacy from './legacy'
export const dynamic = 'force-dynamic'
export const GET = process.env.COMMERCE_V2_ENABLED === 'true' ? Commerce.GET : Legacy.GET
export const PATCH = process.env.COMMERCE_V2_ENABLED === 'true' ? Commerce.PATCH : Legacy.PATCH
export const DELETE = process.env.COMMERCE_V2_ENABLED === 'true' ? Commerce.DELETE : Legacy.DELETE
