/* To-dos: a simple task manager for every login. Anyone can create a task for themselves or assign it to another
   active user, with a due date, priority and notes. Status moves To do → In progress → Done. The assignee is notified
   (bell + phone) when a task is assigned or changed by someone else, and the creator when it is done. Tasks due
   today or overdue also appear in My tasks / Pending tasks. No emails. */
const STATUS = ['todo', 'doing', 'done'];
const PRIO = ['low', 'normal', 'high'];

module.exports = (app, { q, auth, wrap, bad, log, notify }) => {
  const SCHEMA = `
CREATE TABLE IF NOT EXISTS todos(id SERIAL PRIMARY KEY, title TEXT NOT NULL, notes TEXT DEFAULT '', due_date DATE, priority TEXT DEFAULT 'normal',
  status TEXT DEFAULT 'todo', assignee_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_by INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT now(), updated_at TIMESTAMPTZ DEFAULT now(), done_at TIMESTAMPTZ);
CREATE INDEX IF NOT EXISTS todos_assignee ON todos(assignee_id, status);
CREATE INDEX IF NOT EXISTS todos_creator ON todos(created_by, status);`;
  const ROW = `SELECT t.*, to_char(t.due_date,'YYYY-MM-DD') due_date, a.name assignee_name, c.name creator_name FROM todos t
    JOIN users a ON a.id=t.assignee_id LEFT JOIN users c ON c.id=t.created_by`;
  const one = async id => (await q(`${ROW} WHERE t.id=$1`, [id])).rows[0];
  const mayEdit = (t, u) => t && (t.created_by === u.id || t.assignee_id === u.id);
  const dueText = d => d ? new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '';

  app.get('/api/todos/people', auth(), wrap(async (req, res) => {
    res.json((await q(`SELECT u.id, u.name, s.data->>'designation' designation FROM users u LEFT JOIN staff s ON s.id=u.staff_id
      WHERE u.active AND u.role <> 'joiner' AND (s.id IS NULL OR s.status <> 'Left') ORDER BY u.name`)).rows);
  }));
  app.get('/api/todos', auth(), wrap(async (req, res) => {
    const u = req.user;
    res.json((await q(`${ROW} WHERE (t.assignee_id=$1 OR t.created_by=$1) AND (t.status <> 'done' OR t.done_at > now() - interval '30 days')
      ORDER BY (t.status='done'), t.due_date NULLS LAST, CASE t.priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END, t.created_at DESC LIMIT 500`, [u.id])).rows);
  }));
  app.post('/api/todos', auth(), wrap(async (req, res) => {
    const u = req.user, b = req.body || {};
    const title = String(b.title || '').trim().slice(0, 200);
    if (!title) return bad(res, 'Give the task a title');
    const assignee = +b.assignee_id || u.id;
    if (!(await q("SELECT 1 FROM users WHERE id=$1 AND active AND role <> 'joiner'", [assignee])).rows[0]) return bad(res, 'Choose someone with an active login');
    if (b.due_date && !/^\d{4}-\d{2}-\d{2}$/.test(b.due_date)) return bad(res, 'Enter a valid due date');
    const prio = PRIO.includes(b.priority) ? b.priority : 'normal';
    let t;
    if (b.id) {
      const old = await one(+b.id);
      if (!mayEdit(old, u)) return bad(res, 'Only the person who created the task or the person it is assigned to can change it', 403);
      if (assignee !== old.assignee_id && old.created_by !== u.id) return bad(res, 'Only the person who created the task can reassign it', 403);
      await q('UPDATE todos SET title=$1, notes=$2, due_date=$3, priority=$4, assignee_id=$5, updated_at=now() WHERE id=$6', [title, String(b.notes || '').slice(0, 4000), b.due_date || null, prio, assignee, old.id]);
      t = await one(old.id);
      if (assignee !== old.assignee_id && assignee !== u.id)
        await notify(assignee, { key: `todo:${t.id}:to:${assignee}:${Date.now()}`, title: `New task from ${u.name}: ${title}`, body: [t.due_date && 'Due ' + dueText(t.due_date), t.priority === 'high' && 'High priority'].filter(Boolean).join(' · '), link: '#todo' });
      else if (assignee !== u.id) await notify(assignee, { key: `todo:${t.id}:edit:${Date.now()}`, title: `Task updated by ${u.name}: ${title}`, body: t.due_date ? 'Due ' + dueText(t.due_date) : '', link: '#todo' });
    } else {
      const id = (await q('INSERT INTO todos(title, notes, due_date, priority, assignee_id, created_by) VALUES($1,$2,$3,$4,$5,$6) RETURNING id', [title, String(b.notes || '').slice(0, 4000), b.due_date || null, prio, assignee, u.id])).rows[0].id;
      t = await one(id);
      if (assignee !== u.id) await notify(assignee, { key: `todo:${id}:new`, title: `New task from ${u.name}: ${title}`, body: [t.due_date && 'Due ' + dueText(t.due_date), prio === 'high' && 'High priority'].filter(Boolean).join(' · '), link: '#todo' });
      await log(u, 'todo', id, assignee === u.id ? 'to-do added' : 'task assigned', `${title}${assignee === u.id ? '' : ' → ' + t.assignee_name}`);
    }
    res.json(t);
  }));
  app.post('/api/todos/:id/status', auth(), wrap(async (req, res) => {
    const u = req.user, t = await one(+req.params.id), st = req.body?.status;
    if (!mayEdit(t, u)) return bad(res, 'Not your task', 403);
    if (!STATUS.includes(st)) return bad(res, 'Unknown status');
    await q("UPDATE todos SET status=$1, done_at=CASE WHEN $1='done' THEN now() ELSE NULL END, updated_at=now() WHERE id=$2", [st, t.id]);
    if (st === 'done' && t.created_by && t.created_by !== u.id) await notify(t.created_by, { key: `todo:${t.id}:done:${Date.now()}`, title: `Done: ${t.title}`, body: `Completed by ${u.name}`, link: '#todo' });
    res.json({ ok: 1 });
  }));
  app.delete('/api/todos/:id', auth(), wrap(async (req, res) => {
    const t = await one(+req.params.id);
    if (!t || (t.created_by !== req.user.id && !(t.assignee_id === req.user.id && t.created_by === null))) return bad(res, 'Only the person who created the task can delete it', 403);
    await q('DELETE FROM todos WHERE id=$1', [t.id]);
    res.json({ ok: 1 });
  }));

  // for My tasks / Pending tasks: open to-dos due today or overdue
  async function dueFor(userId) {
    return (await q(`SELECT t.id, t.title, t.priority, to_char(t.due_date,'YYYY-MM-DD') due, (t.due_date < (now() AT TIME ZONE 'Asia/Karachi')::date) overdue, c.name creator, t.created_by
      FROM todos t LEFT JOIN users c ON c.id=t.created_by WHERE t.assignee_id=$1 AND t.status <> 'done' AND t.due_date <= (now() AT TIME ZONE 'Asia/Karachi')::date ORDER BY t.due_date`, [userId]).catch(() => ({ rows: [] }))).rows;
  }
  return { dueFor, async init() { await q(SCHEMA); } };
};
