# supabase/off (적용 대상 아님)

여기 있는 SQL은 CI(sql-apply)와 run-checks가 자동으로 적용하지 않는다. 지금 화면에서 쓰지 않는 기능이다.

## 06_storage.sql (캡쳐 저장소, 그림 붙이기)
- 사진 저장소를 쓰지 않기로 해서 뺐다(D-141). 이미 적용된 DB의 버킷·정책·함수는 그대로 두고 지우지 않는다.
- 켜는 방법
  1. `git mv supabase/off/06_storage.sql supabase/sql/06_storage.sql`
  2. `supabase/tests/check_07_misc.sql`, `check_12_reads.sql`은 post_attach가 있으면 저장소 시험을 자동으로 함께 돌린다.
  3. sql-apply를 실행한다(03_board 다음, 07 앞 순서로 적용됨). 여러 번 실행해도 안전하다.
  4. 화면(`supabase_db.js`)은 이미 `captures` 버킷과 post_attach를 부른다.
- 끄고 지우려면 `99_rollback.sql`의 captures 정책·함수 줄을 쓴다(버킷 파일은 대시보드에서 지운다).
