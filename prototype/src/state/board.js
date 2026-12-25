// 자유게시판 글 목록(Board): Caps.db 또는 브라우저 저장, 다른 탭 변경 반영
import { Caps } from '../adapters/caps.js';
import { Local } from '../adapters/store.js';
import { Member } from './members.js';

export const Board = {
  posts: [], listeners: [], unsub: null, status: 'idle', // idle·loading·ready·error (M26-18)
  on(fn) { this.listeners.push(fn); },
  emit() { for (const f of this.listeners) f(this.posts); },
  // 시작: 글을 서버에서 읽지 않는다(게시판을 쓰는 곳은 게시판 화면뿐). 로컬 모드만 저장소 변경을 듣는다 (M26-18)
  start() {
    if (!Caps.db) {
      this.posts = Local.posts(); this.status = 'ready'; this.emit();
      // 로컬 모드: 다른 탭이 올린 글·좋아요·댓글이 새로고침 없이 보이게 저장소 변경을 듣는다
      if (!this.storageOn) { this.storageOn = true; addEventListener('storage', (e) => { if (!Caps.db && (e.key === 'golmok:posts' || e.key === null)) { this.posts = Local.posts(); this.emit(); } }); }
      return;
    }
    // 서버에 연결됐다. 접속 중에 이미 열려 있던 게시판은 기기 글을 보이고 있으니 서버 글로 다시 구독한다 (M26-23)
    if (this.opened) { this.watch(false); this.posts = []; this.status = 'idle'; this.watch(true); }
    this.emit(); // 입구 표시 등 서버 연결 뒤 상태를 화면에 알린다
  },
  // 게시판이 열려 있을 때만 읽는다: 열 때 즉시 1회 + 열려 있는 동안 60초마다(어댑터가 숨은 탭은 건너뜀), 닫으면 그만둔다
  // 열림 상태가 바뀔 때만 동작한다: 다시 그리기(renderBoard)가 매번 불러도 아무것도 하지 않아 emit→다시 그리기 반복이 없다 (M26-18)
  watch(open) {
    open = !!open;
    if (open === !!this.opened) return;
    this.opened = open;
    if (!open) { const u = this.unsub; this.unsub = null; if (u) { try { u(); } catch (e) {} } return; }
    if (!Caps.db) { this.posts = Local.posts(); this.status = 'ready'; this.emit(); return; }
    if (this.status !== 'ready') this.status = 'loading'; // 한 번 읽은 뒤 다시 열면 이전 글을 보이며 갱신
    let u = null;
    try {
      u = Caps.db.collection('posts').orderBy('createdAt', 'desc').limit(60).onSnapshot((snap) => {
        this.posts = snap.docs.map((d) => ({ id: d.id, ...d.data() })); this.status = 'ready'; this.emit();
      }, () => { if (this.status !== 'ready') { this.posts = []; this.status = 'error'; } this.emit(); });
    } catch (e) { if (this.status !== 'ready') { this.posts = []; this.status = 'error'; } this.emit(); return; } // 닫았다 다시 열면 재시도
    if (!this.opened) { if (typeof u === 'function') { try { u(); } catch (e) {} } return; } // 구독 중(동기 콜백) 닫혔으면 남기지 않는다
    this.unsub = typeof u === 'function' ? u : null;
  },
  async add(post) {
    if (Caps.db) { const ref = await Caps.db.collection('posts').add(post); return ref.id; }
    const id = 'l' + Date.now(); this.posts = [{ id, ...post }, ...Local.posts()]; Local.setPosts(this.posts); this.emit(); return id;
  },
  async like(post, on) {
    const me = Caps.uid || 'local';
    if (Caps.db) await Caps.db.doc('posts/' + post.id).update({ likes: { [me]: on } });
    else { this.posts = Local.posts(); const p = this.posts.find((x) => x.id === post.id); if (!p) return; p.likes = { ...(p.likes || {}), [me]: on }; Local.setPosts(this.posts); this.emit(); }
  },
  async comment(post, text) {
    const cid = 'c' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
    const c = { uid: Caps.uid || 'local', nick: Member.me ? Member.me.nick : '이웃', text, at: Date.now() };
    if (Caps.db) await Caps.db.doc('posts/' + post.id).update({ comments: { [cid]: c } });
    else { this.posts = Local.posts(); const p = this.posts.find((x) => x.id === post.id); if (!p) return; p.comments = { ...(p.comments || {}), [cid]: c }; Local.setPosts(this.posts); this.emit(); }
  },
  async remove(post) {
    if (Caps.db) await Caps.db.doc('posts/' + post.id).delete();
    else { this.posts = Local.posts().filter((x) => x.id !== post.id); Local.setPosts(this.posts); this.emit(); }
  },
};
