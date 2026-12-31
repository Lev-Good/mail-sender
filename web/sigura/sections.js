/* Modern email-safe sections. Existing identifiers remain valid for saved shortcuts. */
(() => {
    const cursor = '<span class="sig-cursor-target">כתוב כאן...</span>';
    const icon = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M4 4h16v16H4zm2 2v12h12V6zm2 3h8v2H8zm0 4h5v2H8z"/></svg>';
    const shell = (inside, style = '') => `<table class="sigura-block sig-section" dir="rtl" width="100%" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;margin:12px auto;border-collapse:separate;border-spacing:0;font:15px/1.7 Arial,sans-serif"><tbody><tr><td style="box-sizing:border-box;color:#263247;${style}">${inside}</td></tr></tbody></table>`;
    const label = (text, color) => `<div style="font-size:12px;font-weight:bold;color:${color};margin-bottom:8px">${text}</div>`;
    const item = (name, color, html) => ({ name, color, iconSvg: icon, html });
    window.SiguraDB.sections = {
        border: item('מסגרת נקייה', '#64748b', shell(cursor, 'padding:20px;border:1px solid #dce3eb;border-radius:10px;background:#fff;')),
        shadow: item('כרטיס מודרני', '#4338ca', shell(label('נעים להתעדכן', '#4338ca') + cursor, 'padding:22px;background:#fff;border:1px solid #dfe3ef;border-bottom:3px solid #c7d2fe;border-radius:12px;')),
        note: item('פתק עדין', '#a16207', shell(cursor, 'padding:18px 20px;background:#fffbeb;border:1px solid #f3e5af;border-right:4px solid #d6a640;border-radius:8px;')),
        gradient: item('עדכון בכחול', '#2563eb', shell(label('עדכון חשוב', '#1d4ed8') + cursor, 'padding:22px;background:#eff6ff;border:1px solid #cfe0fb;border-radius:12px;')),
        gold: item('זהב מעודן', '#a67c35', shell(label('מכל הלב', '#8a632b') + cursor, 'padding:22px;background:#fffdf7;border:1px solid #dfcba5;border-top:3px solid #b28b49;border-radius:8px;')),
        sage: item('מרווה שקטה', '#52796f', shell(cursor, 'padding:22px;background:#f1f7f3;border:1px solid #d4e4da;border-radius:12px;')),
        quote: item('ציטוט מודגש', '#7c3aed', shell(`<div style="font-size:30px;line-height:1;color:#8b5cf6;margin-bottom:6px">״</div>${cursor}`, 'padding:18px 22px;background:#faf7ff;border-right:3px solid #a78bfa;border-radius:8px;')),
        dark: item('לילה אלגנטי', '#334155', shell(label('במבט אישי', '#a5b4fc') + `<div style="color:#f1f5f9">${cursor}</div>`, 'padding:24px;background:#172033;border:1px solid #334155;border-radius:12px;color:#f1f5f9;')),
        coral: item('הדגשה חמה', '#c97363', shell(cursor, 'padding:20px;background:#fff5f2;border:1px solid #f0d5cc;border-radius:10px;')),
        success: item('אישור בירוק', '#15803d', shell(label('הכול מסודר', '#166534') + cursor, 'padding:20px;background:#f0fdf4;border:1px solid #bfe5cc;border-right:4px solid #22a061;border-radius:8px;')),
        banner: item('כותרת ותוכן', '#0f766e', shell(`<div style="padding:12px 20px;background:#0f766e;color:#fff;font-weight:bold">כותרת ההודעה</div><div style="padding:20px;background:#fff">${cursor}</div>`, 'border:1px solid #cbdedc;border-radius:10px;overflow:hidden;')),
        minimal: item('פס מינימלי', '#475569', shell(cursor, 'padding:8px 18px;border-right:3px solid #64748b;background:#fff;')),
        letter: item('מכתב אישי', '#9a8768', shell(label('כמה מילים אישיות', '#8c7758') + cursor + '<div style="margin-top:18px;color:#7a6e5c;font-size:13px">בברכה,</div>', 'padding:24px;background:#fcfaf6;border:1px solid #e6dfd3;border-radius:6px;')),
        columns: item('שני אזורים', '#4f46e5', shell(`<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr><td width="50%" valign="top" style="padding:18px;background:#f8fafc;border:1px solid #dfe5ec">${label('כדאי לדעת', '#4338ca')}${cursor}</td><td width="50%" valign="top" style="padding:18px;background:#fff;border:1px solid #dfe5ec">${label('עוד פרטים', '#475569')}מקום לפרטים נוספים...</td></tr></table>`))
    };
})();
