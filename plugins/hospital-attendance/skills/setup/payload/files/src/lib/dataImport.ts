// 직원 명부 엑셀 가져오기(근태관리 스킬, 완성본 ⑪에서 직원 명부만 뗌). 쓰기는 DB 함수(supabase/migrations/att_07_staff_import.sql)를 부른다.
import { useMemo } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { ImportContext, ImportRow, ImportTarget } from '@/domain/dataImport'
import { useEmployees, useSettings } from './data'
import { supabase } from './supabase'
import { useToday } from './today'

/** 파일의 줄과 견줄 것: 이미 있는 직원과 병원 설정의 부서·직종 목록. 창을 열 때 새로 읽는다 */
export function useImportContext(): { ctx: ImportContext | null; error: unknown } {
  const today = useToday()
  const settings = useSettings()
  const employees = useEmployees()
  const ctx = useMemo<ImportContext | null>(() => {
    if (!settings.data || !employees.data) return null
    return {
      today,
      employees: employees.data.map((e) => ({ name: e.name, emp_no: e.emp_no, hire_date: e.hire_date })),
      departments: settings.data.departments,
      jobs: settings.data.jobs,
    }
  }, [today, settings.data, employees.data])
  return { ctx, error: settings.error ?? employees.error }
}

const FN: Record<ImportTarget, string> = { '직원 명부': 'import_employees' }

/** 확인한 줄을 한꺼번에 넣는다. 한 줄이라도 틀리면 DB가 한 줄도 넣지 않는다. 넣은 줄 수를 돌려준다 */
export function useDataImport() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { target: ImportTarget; rows: ImportRow[] }) => {
      const { data, error } = await supabase.rpc(FN[v.target], { p_rows: v.rows })
      if (error) throw error
      return data as number
    },
    onSuccess: () => qc.invalidateQueries(),
  })
}
