// 마케팅 > 고객 후기(후기관리 스킬)의 자료 읽기·쓰기.
// 표는 읽기만 하고, 쓰기는 모두 DB 함수(supabase/migrations/rev_01_reviews.sql)를 부른다. 권한은 DB가 막는다.
// 읽어 둔 자료의 이름은 ['reviews', …]다. 프로그램은 후기 플랫폼에 접속하지 않는다.
import { useMemo } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { readReviewSettings } from '@/domain/reviewSettings'
import { canUseReviews, type ReviewDraft, type ReviewSentiment, type ReviewTopic, type ReviewVia } from '@/domain/reviews'
import { useMe } from './auth'
import { useSettings } from './data'
import { supabase } from './supabase'

export interface ReviewRow {
  id: string
  platform: string
  written_on: string
  treated_on: string | null
  written_time: string | null
  rating: number | null
  treatment: string | null
  content: string
  replied: boolean
  source_url: string | null
  via: ReviewVia
  sentiment: ReviewSentiment
  topics: ReviewTopic[]
  class_by: '규칙' | '사람' | 'AI'
  checked_at: string | null
  checked_name: string | null
  handle_memo: string | null
  status: '정상' | '뺌'
  created_at: string
  created_name: string | null
}

const COLS = 'id, platform, written_on, treated_on, written_time, rating, treatment, content, replied, source_url, via, sentiment, topics, class_by, checked_at, checked_name, handle_memo, status, created_at, created_name'

/** 한 번에 1,000줄까지만 오므로 끝까지 나눠 읽는다. */
async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999)
    if (error) throw error
    const rows = (data ?? []) as T[]
    out.push(...rows)
    if (rows.length < 1000) return out
  }
}

/** 지금 로그인한 사람이 고객 후기를 쓸 수 있는지 */
export function useCanUseReviews() {
  const me = useMe()
  return useMemo(() => canUseReviews(me.role, me.perms), [me.role, me.perms])
}

/** 병원 설정의 고객 후기 칸(쓰는 플랫폼, 확인할 후기 별점, 시술 목록) */
export function useReviewSettings() {
  const settings = useSettings()
  const data = useMemo(() => (settings.data ? readReviewSettings(settings.data) : undefined), [settings.data])
  return { data, isLoading: settings.isLoading, error: settings.error }
}

/** from~to 사이에 쓴 후기. 뺀 후기도 함께 온다(화면이 거른다). */
export function useReviews(from: string, to: string, enabled = true) {
  return useQuery({
    queryKey: ['reviews', 'list', from, to],
    enabled: enabled && from <= to,
    queryFn: async () =>
      (
        await readAll<ReviewRow>((a, b) =>
          supabase.from('mkt_reviews').select(COLS).gte('written_on', from).lte('written_on', to).order('written_on', { ascending: false }).order('written_time', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false }).range(a, b),
        )
      ).map((r) => ({ ...r, rating: r.rating === null ? null : Number(r.rating), written_time: r.written_time ? r.written_time.slice(0, 5) : null, topics: r.topics ?? [] })),
  })
}

/** 아직 확인하지 않은 후기 가운데 별점이나 분류로 확인이 필요할 수 있는 것(홈 카드). 지난 90일만 본다. */
export function useUncheckedReviews(from: string, enabled = true) {
  return useQuery({
    queryKey: ['reviews', 'unchecked', from],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('mkt_reviews')
        .select('id, rating, sentiment, checked_at, written_on')
        .eq('status', '정상')
        .is('checked_at', null)
        .gte('written_on', from)
        .order('written_on', { ascending: false })
        .limit(1000)
      if (error) throw error
      return ((data ?? []) as { id: string; rating: number | null; sentiment: ReviewSentiment; checked_at: string | null; written_on: string }[]).map((r) => ({ ...r, rating: r.rating === null ? null : Number(r.rating) }))
    },
  })
}

/** DB 함수를 부르고, 끝나면 후기 자료를 새로 읽는다. */
function useReviewRpc<V, R = unknown>(fn: string, args: (v: V) => Record<string, unknown>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: V) => {
      const { data, error } = await supabase.rpc(fn, args(v))
      if (error) throw error
      return data as R
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['reviews'] }),
  })
}

export const useReviewImport = () => useReviewRpc<{ rows: ReviewDraft[]; via: ReviewVia }, { added: number; skipped: number }>('mkt_review_import', (v) => ({ p_rows: v.rows, p_via: v.via }))

export const useReviewClassify = () => useReviewRpc<{ id: string; sentiment: ReviewSentiment; topics: ReviewTopic[] }>('mkt_review_classify', (v) => ({ p_id: v.id, p_sentiment: v.sentiment, p_topics: v.topics, p_by: '사람' }))

/** 낱말 규칙으로 나눈 후기(사람이 고치지 않은 것)를 지금 규칙으로 다시 나눈다. 바뀐 줄 수를 돌려받는다. */
export const useReviewReclassify = () =>
  useReviewRpc<{ id: string; sentiment: ReviewSentiment; topics: ReviewTopic[] }[], { changed: number }>('mkt_review_reclassify', (rows) => ({ p_rows: rows }))

export const useReviewCheck = () => useReviewRpc<{ id: string; checked: boolean; memo: string }>('mkt_review_check', (v) => ({ p_id: v.id, p_checked: v.checked, p_memo: v.memo }))

export const useReviewSetStatus = () => useReviewRpc<{ id: string; status: '정상' | '뺌' }>('mkt_review_set_status', (v) => ({ p_id: v.id, p_status: v.status }))
