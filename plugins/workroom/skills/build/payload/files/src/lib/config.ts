// 설정 파일(src/workroom.config.json)을 한 번 읽어 둔다. 메뉴와 칸, 대시보드 카드가 여기서 나온다.
// 글자로 읽어서 직접 푼다. 파일이 약속과 달라도 빌드와 화면이 멈추지 않게 하려는 것이다.
import rawText from '@/workroom.config.json?raw'
import { readConfigText } from '@/domain/config'

export const config = readConfigText(rawText)

if (config.problems.length > 0) console.warn('[설정 파일] 건너뛴 부분이 있어요.\n' + config.problems.join('\n'))
