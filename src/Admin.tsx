import {AdminMonitoring} from './AdminMonitoring';
import {useEffect, useState} from 'react';
import {paginateItems} from './Pagination';
import {ApiUsage} from './ApiUsage';
import {AdminHistory} from './AdminHistory';
import type {AirportInfo} from './model';
import {localizeServiceMessage} from './localization';

type Invitation = {id: string; role: string; uses: number; max_uses: number; expires_at: number; revoked: number};
type Unassigned = {id: string; number: string; date: string; origin: string; destination: string};
type Member = {id: string; email: string; name: string; role: string; revoked: number};

async function request(path: string, options: RequestInit = {}) {
  const response = await fetch('/api/admin/' + path, {
    ...options,
    headers: {'Content-Type': 'application/json', ...options.headers},
  });
  const value = await response.json();
  if (!response.ok) throw Error(localizeServiceMessage(value.error || '管理要求失敗。'));
  return value;
}

export function Admin({airports={}}:{airports?:Record<string,AirportInfo>}) {
  const [invites, setInvites] = useState<Invitation[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [unassigned, setUnassigned] = useState<Unassigned[]>([]);
  const [assignments, setAssignments] = useState<Record<string, string>>({});
  const [memberPage, setMemberPage] = useState(1);
  const activeMembers = members.filter(member => !member.revoked), revokedMembers = members.filter(member => member.revoked);
  const [revokedPage, setRevokedPage] = useState(1);
  const memberSlice = paginateItems(activeMembers, memberPage, 2), revokedSlice = paginateItems(revokedMembers, revokedPage, 2);
  useEffect(() => setMemberPage(current => Math.min(current, Math.max(1, memberSlice.totalPages))), [memberSlice.totalPages]);
  useEffect(() => setRevokedPage(current => Math.min(current, Math.max(1, revokedSlice.totalPages))), [revokedSlice.totalPages]);

  const [invitePage, setInvitePage] = useState(1);
  const [inviteNow, setInviteNow] = useState(Date.now);

  useEffect(() => {
    const timer = window.setInterval(
      () => setInviteNow(Date.now()), 30000
    );
    return () => window.clearInterval(timer);
  }, []);

  const revokedInvites = invites.filter(i => !!i.revoked);

  const usedInvites = invites.filter(i =>
    !i.revoked && i.uses >= i.max_uses
  );

  const expiredInvites = invites.filter(i =>
    !i.revoked && i.uses < i.max_uses &&
    i.expires_at <= inviteNow
  );

  const activeInvites = invites.filter(i =>
    !i.revoked && i.uses < i.max_uses &&
    i.expires_at > inviteNow
  );

  const inviteSlice = paginateItems(
    activeInvites, invitePage, 3
  );

  useEffect(() => {
    setInvitePage(current =>
      Math.min(current, Math.max(1, inviteSlice.totalPages))
    );
  }, [inviteSlice.totalPages]);

  const [role, setRole] = useState('member');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');

  const load = () => {
    request('invitations').then(setInvites).catch(value => setError(value.message));
    request('members').then(setMembers).catch(value => setError(value.message));
    request('unassigned').then(setUnassigned).catch(value => setError(value.message));
  };
  useEffect(load, []);

  async function run(action: () => Promise<void>) {
    try {
      await action();
      setError('');
    } catch (value) {
      setError(value instanceof Error ? value.message : '管理要求失敗。');
    }
  }

  return (
    <div className="admin-page">
      <div className="kicker">私人航班日記</div>
      <h1>管理存取權限</h1>
      <div className="admin-columns">
        <section className="card admin-card">
          <h2>邀請</h2>
          <p>邀請碼七天後到期，且僅能使用一次。</p>
          <label className="admin-invite-role">
            邀請角色
            <select aria-label="邀請角色" value={role} onChange={event => setRole(event.target.value)}>
              <option value="member">一般成員</option>
              <option value="viewer">檢視者（唯讀）</option>
            </select>
          </label>
          <button className="primary admin-create" onClick={() => void run(async () => {
            const value = await request('invitations', {method: 'POST', body: JSON.stringify({role, max_uses: 1, days: 7})});
            setCode(value.code);
            load();
          })}>建立邀請</button>
          {code && <p className="admin-invite-code">請立即複製邀請碼；此碼不會再次顯示：<strong>{code}</strong>
            <button type="button" onClick={() => void run(async () => {
              await navigator.clipboard.writeText(code);
            })}>複製邀請碼</button>
          </p>}

          <div className="admin-invite-section">
            <h3>可用邀請 <small>共 {activeInvites.length} 組</small></h3>

            {activeInvites.length === 0 &&
              <p className="empty">目前沒有可用的邀請碼。</p>}

            {inviteSlice.items.map(invite => (
              <div className="admin-list-row" key={invite.id}>
                <span className="admin-member-info">
                  <strong>
                    {invite.role === 'viewer' ? '檢視者' : '一般成員'}
                  </strong>
                  <small>
                    未使用 · {invite.uses}/{invite.max_uses} ·
                    {' '}{new Date(invite.expires_at)
                      .toLocaleDateString('zh-TW')} 到期
                  </small>
                </span>

                <button type="button" onClick={() => {
                  if (confirm('確定要撤銷此邀請嗎？')) {
                    void run(async () => {
                      await request('invitations/' + invite.id, {
                        method: 'DELETE'
                      });
                      setCode('');
                      load();
                    });
                  }
                }}>撤銷</button>
              </div>
            ))}

            {inviteSlice.totalPages > 1 &&
              <div className="admin-member-pages">
                <button
                  type="button"
                  aria-label="邀請上一頁"
                  disabled={inviteSlice.page <= 1}
                  onClick={() => setInvitePage(page => page - 1)}
                >‹</button>

                <span>
                  {inviteSlice.page} / {inviteSlice.totalPages}
                </span>

                <button
                  type="button"
                  aria-label="邀請下一頁"
                  disabled={inviteSlice.page >= inviteSlice.totalPages}
                  onClick={() => setInvitePage(page => page + 1)}
                >›</button>
              </div>}
          </div>

          <div className="admin-invite-section">
            <h3>邀請紀錄</h3>

            {[
              {label: '已使用邀請', items: usedInvites},
              {label: '已過期邀請', items: expiredInvites},
              {label: '已撤銷邀請', items: revokedInvites}
            ].map(group => (
              <details
                className="admin-invite-history"
                key={group.label}
              >
                <summary>
                  {group.label}（{group.items.length}）
                </summary>

                <div className="admin-invite-history-list">
                  {group.items.length === 0 &&
                    <p className="empty">沒有相關邀請紀錄。</p>}

                  {group.items.map(invite => (
                    <div className="admin-list-row" key={invite.id}>
                      <span className="admin-member-info">
                        <strong>
                          {invite.role === 'viewer'
                            ? '檢視者' : '一般成員'}
                        </strong>
                        <small>
                          {invite.uses}/{invite.max_uses} ·
                          {' '}{new Date(invite.expires_at)
                            .toLocaleDateString('zh-TW')} 到期
                        </small>
                      </span>
                    </div>
                  ))}
                </div>
              </details>
            ))}
          </div>
        </section>
        <section className="card admin-card admin-members">
          <h2>成員 <small>共 {activeMembers.length} 位</small></h2>
          {memberSlice.items.map(member => (
            <p className="admin-list-row" key={member.id}>
              <span className="admin-member-info"><strong>{member.name}</strong><small>{member.email}</small><span>{member.role === 'viewer' ? '檢視者' : member.role === 'admin' ? '管理員' : '一般成員'}{member.revoked ? ' · 已撤銷' : ''}</span></span>
              <span className="admin-member-actions">
              {!member.revoked && member.role === 'viewer' && (
                <button onClick={() => void run(async () => {
                  await request('members/' + member.id, {method: 'PATCH', body: JSON.stringify({role: 'member'})});
                  load();
                })}>設為一般成員</button>
              )}
              {!member.revoked && member.role !== 'admin' && (
                <button onClick={() => {
                  if (confirm('確定要撤銷此成員的存取權限嗎？')) {
                    void run(async () => {
                      await request('members/' + member.id, {method: 'DELETE'});
                      load();
                    });
                  }
                }}>撤銷存取權限</button>
              )}
              </span>
            </p>
          ))}
          {memberSlice.totalPages > 1 && <div className="admin-member-pages"><button type="button" aria-label="成員上一頁" disabled={memberSlice.page <= 1} onClick={() => setMemberPage(page => page - 1)}>‹</button><span>{memberSlice.page} / {memberSlice.totalPages}</span><button type="button" aria-label="成員下一頁" disabled={memberSlice.page >= memberSlice.totalPages} onClick={() => setMemberPage(page => page + 1)}>›</button></div>}
          {revokedMembers.length > 0 && <details><summary>已撤銷成員（{revokedMembers.length}）</summary>{revokedSlice.items.map(member => <p className="admin-list-row" key={member.id}><span className="admin-member-info"><strong>{member.name}</strong><small>{member.email}</small><span>已撤銷</span></span><button type="button" onClick={() => {if(confirm(`確定永久移除 ${member.name}？此成員的個人航班與設定也會刪除，無法復原。`))void run(async()=>{await request('members/'+member.id+'/permanent',{method:'DELETE',body:JSON.stringify({confirm:'DELETE'})});load()})}}>永久移除</button></p>)}{revokedSlice.totalPages > 1 && <div className="admin-member-pages"><button type="button" aria-label="已撤銷成員上一頁" disabled={revokedSlice.page<=1} onClick={()=>setRevokedPage(page=>page-1)}>‹</button><span>{revokedSlice.page} / {revokedSlice.totalPages}</span><button type="button" aria-label="已撤銷成員下一頁" disabled={revokedSlice.page>=revokedSlice.totalPages} onClick={()=>setRevokedPage(page=>page+1)}>›</button></div>}</details>}

        </section>
      </div>
      <section className="card admin-card">
        <h2>指派既有共用航班</h2>
        <p>這些舊紀錄尚未確認擁有者。請確認所屬日記後再指派。</p>
        {unassigned.length ? unassigned.map(flight => (
          <p className="admin-list-row" key={flight.id}>
            {flight.date} · {flight.number} · {flight.origin || '?'} → {flight.destination || '?'}
            {' '}<select
              aria-label={`${flight.number} ${flight.date} 的擁有者`}
              value={assignments[flight.id] || ''}
              onChange={event => setAssignments({...assignments, [flight.id]: event.target.value})}
            >
              <option value="">選擇成員</option>
              {members.filter(member => !member.revoked && member.role).map(member => (
                <option value={member.id} key={member.id}>{member.name}</option>
              ))}
            </select>
            {' '}<button disabled={!assignments[flight.id]} onClick={() => void run(async () => {
              await request('unassigned/' + flight.id, {method: 'POST', body: JSON.stringify({owner_id: assignments[flight.id]})});
              load();
            })}>指派</button>
          </p>
        )) : <p className="empty">沒有待指派的航班。</p>}
      </section>
      <AdminHistory members={activeMembers} airports={airports}/>
      <ApiUsage />
      <AdminMonitoring />
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
