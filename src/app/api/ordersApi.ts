import { baseApi } from './baseApi'
import { asList, unwrapData } from '@/lib/api/unwrap'

export type ApiRecord = Record<string, unknown>

export const ordersApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    createOrder: build.mutation<
      ApiRecord,
      {
        eventId: string | number
        body: {
          items?: { ticketId: number; quantity: number; seatIds?: number[] }[]
          beneficiaries?: {
            quantity_id: number
            name: string
            // A sports ticket's holder (Ministry of Sport rules).
            nationality?: string
            residence?: string
            birth_date?: string
            gender?: 'male' | 'female'
          }[]
          seatIds?: number[]
          holdId?: string
          ticketId?: number
          quantity?: number
          /** Required. Omitting it fails with `session_required`. */
          sessionId?: number
          /** The customer ticked a trip operator's terms (Al-Haddad trips). */
          supplierTermsAccepted?: boolean
          /** ...and agreed to their details being shared with it. */
          supplierDataConsent?: boolean
          /** Where the operator reaches them, when their account has no number. */
          contactPhone?: string
          /** The total the customer was shown (a trip operator's prices change by day). */
          expectedAmount?: number
          /** "I'm not a robot" (sports events). */
          botCheckToken?: string
          /** This booking's one-time key: sent again, the same order comes back. */
          requestKey?: string
        }
      }
    >({
      query: ({ eventId, body }) => ({
        url: `/tickets/events/${eventId}/orders`,
        method: 'POST',
        body,
      }),
      transformResponse: (response: unknown) => unwrapData<ApiRecord>(response) ?? {},
      invalidatesTags: ['Order', 'Ticket'],
    }),
    cancelOrder: build.mutation<ApiRecord, string | number>({
      query: (orderId) => ({
        url: `/tickets/orders/${orderId}/cancel`,
        method: 'PUT',
      }),
      invalidatesTags: ['Order', 'Ticket'],
    }),
    // The whole order back, while the event's refund window is open; the
    // server checks the same rule it reports as `canRequestRefund`.
    requestRefund: build.mutation<ApiRecord, string | number>({
      query: (orderId) => ({
        url: `/tickets/orders/${orderId}/refund-request`,
        method: 'POST',
      }),
      transformResponse: (response: unknown) => unwrapData<ApiRecord>(response) ?? {},
      invalidatesTags: ['Order', 'Ticket'],
    }),
    payOrder: build.mutation<
      ApiRecord,
      { orderId: number; brand: 'CREDIT' | 'APPLE' | 'WALLET'; returnUrl?: string }
    >({
      query: (body) => ({
        url: '/tickets/orders/pay',
        method: 'POST',
        body,
      }),
      transformResponse: (response: unknown) => unwrapData<ApiRecord>(response) ?? {},
      invalidatesTags: ['Order', 'Ticket', 'Wallet'],
    }),
    getOrders: build.query<ApiRecord[], void>({
      query: () => '/tickets/orders',
      transformResponse: (response: unknown) => asList<ApiRecord>(response),
      providesTags: [{ type: 'Order', id: 'LIST' }],
    }),
    getOrderDetails: build.query<ApiRecord, string | number>({
      query: (orderId) => `/tickets/orders/${orderId}`,
      transformResponse: (response: unknown) => unwrapData<ApiRecord>(response) ?? {},
      providesTags: (_r, _e, id) => [{ type: 'Order', id: String(id) }],
    }),
    applyPromoCode: build.mutation<ApiRecord, { orderId: number; promoCode: string }>({
      query: (body) => ({
        url: '/tickets/orders/promo/apply',
        method: 'POST',
        body,
      }),
      transformResponse: (response: unknown) => unwrapData<ApiRecord>(response) ?? {},
      invalidatesTags: ['Order'],
    }),
  }),
})

export const {
  useCreateOrderMutation,
  useCancelOrderMutation,
  useRequestRefundMutation,
  usePayOrderMutation,
  useGetOrdersQuery,
  useGetOrderDetailsQuery,
  useApplyPromoCodeMutation,
} = ordersApi
