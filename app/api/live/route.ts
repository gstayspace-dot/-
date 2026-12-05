import * as Commerce from './commerce'
import * as Legacy from './legacy'
export const dynamic = 'force-dynamic'
export const GET = process.env.COMMERCE_V2_ENABLED === 'true' ? Commerce.GET : Legacy.GET
export const POST = process.env.COMMERCE_V2_ENABLED === 'true' ? Commerce.POST : Legacy.POST
export const DELETE = process.env.COMMERCE_V2_ENABLED === 'true' ? Commerce.DELETE : Legacy.DELETE
