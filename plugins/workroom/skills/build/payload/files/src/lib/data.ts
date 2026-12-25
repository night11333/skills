// 화면이 쓰는 자료 읽기·쓰기. 표는 records 하나다. 내 기록만 보이게 하는 것은 DB의 RLS가 맡고, 여기서는 요청만 보낸다.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { readRecord, readRecords, type RecordRow } from '@/domain/records'
import { explain, supabase } from './supabase'

/** 한 번에 읽는 기록 수. 이보다 많으면 최근 것만 보인다. */
export const LIST_LIMIT = 1000

/** 메뉴 하나의 기록. 만든 때가 늦은 것부터. */
export function useRecords(menuKey: string) {
  return useQuery({
    queryKey: ['records', 'menu', menuKey],
    queryFn: async () => {
      const { data, error } = await supabase.from('records').select('*').eq('menu', menuKey).order('created_at', { ascending: false }).limit(LIST_LIMIT)
      if (error) throw new Error(explain(error))
      return readRecords(data)
    },
  })
}

/** 모든 메뉴에서 아직 확인하지 않은 기록 */
export function useUnconfirmed() {
  return useQuery({
    queryKey: ['records', 'unconfirmed'],
    queryFn: async () => {
      const { data, error } = await supabase.from('records').select('*').eq('confirmed', false).order('created_at', { ascending: false }).limit(LIST_LIMIT)
      if (error) throw new Error(explain(error))
      return readRecords(data)
    },
  })
}

function useRefreshRecords() {
  const qc = useQueryClient()
  return () => qc.invalidateQueries({ queryKey: ['records'] })
}

function one(data: unknown): RecordRow {
  const record = readRecord(data)
  if (!record) throw new Error('저장한 기록을 읽지 못했어요.')
  return record
}

/** 내가 화면에서 넣는 기록은 처음부터 확인한 것으로 저장한다. owner 는 DB 가 로그인한 사람으로 채운다. */
export function useAddRecord() {
  const refresh = useRefreshRecords()
  return useMutation({
    mutationFn: async ({ menu, data }: { menu: string; data: Record<string, unknown> }) => {
      const res = await supabase.from('records').insert({ menu, data, source: 'me', confirmed: true }).select('*').single()
      if (res.error) throw new Error(explain(res.error))
      return one(res.data)
    },
    onSuccess: refresh,
  })
}

/** 기록 고치기. data 만 주면 내용을 고치고, confirmed: true 를 주면 확인한 것으로 바꾼다. */
export function useUpdateRecord() {
  const refresh = useRefreshRecords()
  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: { data?: Record<string, unknown>; confirmed?: true } }) => {
      const res = await supabase.from('records').update(patch).eq('id', id).select('*').single()
      if (res.error) throw new Error(explain(res.error))
      return one(res.data)
    },
    onSuccess: refresh,
  })
}

export function useDeleteRecord() {
  const refresh = useRefreshRecords()
  return useMutation({
    mutationFn: async (id: string) => {
      // 지운 줄이 돌아오지 않으면 지워지지 않은 것이다.
      const { data, error } = await supabase.from('records').delete().eq('id', id).select('id')
      if (error) throw new Error(explain(error))
      if (!data?.length) throw new Error('기록을 찾지 못했어요. 이미 지운 기록일 수 있어요.')
    },
    onSuccess: refresh,
  })
}
