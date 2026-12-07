import { baseApi } from './baseApi'

/** One part of the booking & cancellation policy for an operator's trip. */
export interface PolicySection {
  title: string
  text?: string
  items?: string[]
  table?: { head: string[]; rows: string[][] }
}

export interface TripPolicy {
  lang: string
  title: string
  intro?: string
  sections: PolicySection[]
}

/**
 * Our booking & cancellation policy for Al-Haddad trips (the same text the
 * app's drawer shows), never the operator's own pages (owner, 7 Dec 2026).
 */
export const partnerPolicyApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getTripPolicy: build.query<TripPolicy, string>({
      query: (lang) => ({ url: '/partners/haddad/policy', headers: { 'Accept-Language': lang } }),
      transformResponse: (response: { data: TripPolicy }) => response.data,
    }),
  }),
})

export const { useGetTripPolicyQuery } = partnerPolicyApi
