/**
 * Sigura V5.0 - The Complete Ultimate Library
 * Restored ALL Categories from stable branch, optimized with Premium Fonts.
 */

// 1. Load Fonts Injection Reference (Upgraded for Premium)
window.SiguraFontsLink = `<link href="https://fonts.googleapis.com/css2?family=Assistant:wght@300;400;600;700&family=Frank+Ruhl+Libre:wght@400;700&family=Heebo:wght@300;400;700&family=Playfair+Display:wght@400;700&family=Rubik:wght@300;400;500;700&display=swap" rel="stylesheet">`;

// 2. Map for coding usage
window.SiguraFonts = {
    assistant: "'Assistant', sans-serif",
    rubik: "'Rubik', sans-serif",
    frank: "'Frank Ruhl Libre', serif",
    heebo: "'Heebo', sans-serif"
};

// 3. The Core Complete Database
window.SiguraDB = {
    
    // --- מקטעים (Sections) ---
    sections: {
        border: {
            name: "מסגרת נקייה",
            iconSvg: '<svg viewBox="0 0 24 24"><path d="M19 4H5a2 2 0 00-2 2v12a2 2 0 002 2h14a2 2 0 002-2V6a2 2 0 00-2-2zm0 14H5V8h14v10z" fill="currentColor"/></svg>',
            html: `<div class="sigura-block sig-section" data-sig-font="modern" style="width:80%; max-width:600px; margin:15px auto; font-family:'Assistant', sans-serif; border:1px solid #dadce0; padding:25px; border-radius:8px; background:#fff;"><span class="sig-cursor-target">כתוב כאן...</span></div>`
        },
        shadow: {
            name: "כרטיס צף (תקני)",
            iconSvg: '<svg viewBox="0 0 24 24"><path d="M3 3v18h18V3H3zm16 16H5V5h14v14z" fill="currentColor"/><path d="M7 7h10v2H7z" fill="currentColor" opacity="0.3"/></svg>',
            html: `<div class="sigura-block sig-section" data-sig-font="modern" style="width:80%; max-width:600px; margin:15px auto; background-color:#f4f6f8; padding:20px; border-radius:12px;"><div style="background-color:#ffffff; border:1px solid #d1d5db; border-bottom:4px solid #b0b8c4; border-radius:8px; padding:25px; font-family:'Assistant', sans-serif; box-shadow: 0 4px 12px rgba(0,0,0,0.05);"><span class="sig-cursor-target">כתוב כאן...</span></div></div>`
        },
        note: {
            name: "פתקית",
            iconSvg: '<svg viewBox="0 0 24 24"><path d="M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z" fill="currentColor"/></svg>',
            html: `<div class="sigura-block sig-section" data-sig-font="hand" style="width:80%; max-width:600px; margin:15px auto; font-family:'Assistant', sans-serif; font-size:18px; line-height:1.6; background:#fff9c4; border-right:4px solid #fbc02d; padding:20px 30px; border-radius:2px 12px 12px 12px; box-shadow:2px 4px 8px rgba(0,0,0,0.05);"><span class="sig-cursor-target">כתוב כאן...</span></div>`
        },
        gradient: {
            name: "מודרני הייטק",
            iconSvg: '<svg viewBox="0 0 24 24"><path d="M19.22 4.09l-3.32-3.32c-.39-.39-1.02-.39-1.41 0l-1.99 1.99 4.73 4.73 1.99-1.99c.39-.39.39-1.03 0-1.41zM2.87 19.3L13 9.17 8.27 4.44 1.45 11.26c-.39.39-.39 1.02 0 1.41l1.42 1.42 4.71 4.71-3.3 3.3.71.71 4.96-4.96L3.58 20l-.71-.71z" fill="currentColor"/></svg>',
            html: `<div class="sigura-block sig-section" data-sig-font="modern" style="width:80%; max-width:600px; margin:15px auto; font-family:'Rubik', sans-serif; background:linear-gradient(135deg, #f0f9ff 0%, #e0f2fe 100%); padding:25px; border-radius:12px; border:1px solid #bae6fd; color:#0c4a6e; box-shadow: 0 4px 10px rgba(186, 230, 253, 0.2);"><span class="sig-cursor-target">כתוב כאן...</span></div>`
        },
        gold: {
            name: "יוקרתי / תורני",
            iconSvg: '<svg viewBox="0 0 24 24"><path d="M5 4v3h5.5v12h3V7H19V4z" fill="currentColor"/></svg>',
            html: `<div class="sigura-block sig-section" data-sig-font="torah" style="width:80%; max-width:600px; margin:15px auto; font-family:'Frank Ruhl Libre', serif; border:double 4px #d4af37; padding:20px; background:#fffdf5; color:#3e2723;"><span class="sig-cursor-target">כתוב כאן...</span></div>`
        }
    },

    // --- מפרידים (Dividers) ---
    dividers: {
        simple: `<div style="width:75%; margin:20px auto; border-top:1px solid #e0e0e0;"></div>`,
        dots: `<div style="width:75%; margin:20px auto; text-align:center; color:#ccc; letter-spacing:12px; font-size:20px; font-family:sans-serif;">• • •</div>`,
        neon: `<div style="width:75%; margin:20px auto; height:2px; background: linear-gradient(90deg, transparent, #00c6ff, transparent);"></div>`,
        gold: `<div style="width:75%; margin:20px auto; height:1px; background: linear-gradient(to right, transparent, #d4af37, transparent);"></div>`
    },

    // --- כפתורים (Buttons) ---
    buttons: [
        { name: "כחול מודרני", style: `background-color:#2563eb;color:#ffffff;border-radius:8px;padding:12px 28px;text-decoration:none;font-weight:600;display:inline-block;font-family:'Assistant',sans-serif;font-size:15px;box-shadow:0 4px 6px rgba(37,99,235,0.2);` },
        { name: "שחור יוקרתי", style: `background-color:#1a1a1a;color:#ffffff;border-radius:4px;padding:14px 32px;text-decoration:none;text-transform:uppercase;letter-spacing:1.5px;font-weight:500;display:inline-block;font-size:12px;font-family:'Assistant',sans-serif;border:1px solid #333;` },
        { name: "וואטסאפ", style: `background-color:#25D366;color:#ffffff;border-radius:50px;padding:10px 24px;text-decoration:none;font-weight:bold;display:inline-block;box-shadow:0 2px 8px rgba(37,211,102,0.25);font-family:sans-serif;` },
        { name: "כתום המרה", style: `background:linear-gradient(to bottom right, #ff7e5f, #feb47b);color:#fff;border-radius:6px;padding:14px 35px;text-decoration:none;font-weight:bold;display:inline-block;box-shadow:0 4px 10px rgba(255,126,95,0.3);text-shadow:0 1px 2px rgba(0,0,0,0.1);font-family:'Assistant',sans-serif;` },
        { name: "לינק נקי", style: `color:#2563eb;text-decoration:none;border-bottom:2px solid #bfdbfe;padding-bottom:2px;font-weight:600;display:inline-block;font-family:'Assistant',sans-serif;` },
        { name: "זהב", style: `background:linear-gradient(135deg, #bf953f, #fcf6ba, #b38728);color:#3e2723;border-radius:4px;padding:12px 30px;text-decoration:none;font-weight:bold;display:inline-block;font-family:'Frank Ruhl Libre', serif;box-shadow:0 2px 5px rgba(179,135,40,0.3);` },
        { name: "אפור עדין", style: `background:#f3f4f6;color:#374151;border-radius:6px;padding:10px 20px;text-decoration:none;font-weight:500;display:inline-block;border:1px solid #e5e7eb;font-family:'Assistant',sans-serif;` }
    ],

    // --- תבניות (Templates) ---
    templates: {
        
        // 1. עסקי ורשמי
        business: {
            label: "💼 עסקי ורשמי",
            items: [
                {
                    id: "biz_card_shadow",
                    name: "כרטיס מודרני",
                    content: `<div class="sigura-block" data-sig-font="modern" style="background-color:#f8fafc;padding:40px 20px;"><div class="sig-editable" style="background:#ffffff;max-width:600px;margin:0 auto;border-radius:12px;padding:40px;box-shadow:0 10px 15px -3px rgba(0,0,0,0.05);border:1px solid #e2e8f0;font-family:'Assistant', sans-serif;"><div style="border-bottom:2px solid #3b82f6;width:40px;margin-bottom:20px;"></div><h2 style="color:#1e293b;margin:0 0 15px 0;font-size:24px;">כותרת ההודעה</h2><div style="color:#475569;line-height:1.6;font-size:16px;"><span class="sig-cursor-target"></span>הכנס את תוכן ההודעה כאן...</div><div style="margin-top:30px;padding-top:20px;border-top:1px solid #f1f5f9;color:#94a3b8;font-size:14px;">בברכה,<br>צוות החברה</div></div></div>`
                },
                {
                    id: "biz_blue_header",
                    name: "ראש כחול",
                    content: `<div class="sigura-block" data-sig-font="modern"><div class="sig-editable" style="max-width:600px;margin:0 auto;border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;font-family:'Assistant', sans-serif;"><div style="background:#1e3a8a;padding:30px;text-align:center;"><h1 style="color:#ffffff;margin:0;font-size:22px;letter-spacing:1px;">עדכון חשוב</h1></div><div style="padding:40px;background:#fff;color:#333;line-height:1.6;"><p><span class="sig-cursor-target"></span>שלום רב,</p></div><div style="background:#f9fafb;padding:15px;text-align:center;font-size:12px;color:#6b7280;border-top:1px solid #e5e7eb;">© כל הזכויות שמורות</div></div></div>`
                },
                {
                    id: "biz_minimal_clean",
                    name: "מינימליסטי נקי",
                    content: `<div class="sigura-block" data-sig-font="clean" style="padding:30px;"><div class="sig-editable" style="max-width:580px;margin:0 auto;font-family:'Assistant', sans-serif;"><p style="font-size:12px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;font-weight:bold;margin-bottom:10px;">עדכון מערכת</p><h1 style="font-size:28px;color:#111827;margin-top:0;margin-bottom:25px;font-weight:300;">הפשטות היא התחכום האולטימטיבי.</h1><div style="font-size:16px;color:#374151;line-height:1.8;"><span class="sig-cursor-target"></span>טקסט רץ...</div><div style="height:1px;background:#e5e7eb;margin:30px 0;"></div></div></div>`
                },
                {
                    id: "biz_sidebar_accent",
                    name: "פס צד ירוק",
                    content: `<div class="sigura-block" data-sig-font="modern" style="background:#f0fdf4;padding:40px;"><div class="sig-editable" style="background:#fff;max-width:600px;margin:0 auto;border-right:6px solid #16a34a;padding:40px;box-shadow:0 4px 6px -1px rgba(0,0,0,0.05);font-family:'Assistant', sans-serif;"><h3 style="color:#166534;margin-top:0;">אישור ביצוע</h3><p style="color:#374151;font-size:16px;line-height:1.6;"><span class="sig-cursor-target"></span>המשימה הושלמה בהצלחה.</p></div></div>`
                },
                {
                    id: "biz_dark_mode",
                    name: "דארק מוד",
                    content: `<div class="sigura-block" data-sig-font="modern" style="background:#111827;padding:40px;"><div class="sig-editable" style="background:#1f2937;max-width:600px;margin:0 auto;padding:40px;border-radius:12px;border:1px solid #374151;color:#f3f4f6;font-family:'Assistant', sans-serif;"><div style="color:#60a5fa;font-weight:bold;margin-bottom:10px;">ניוזלטר טכני</div><h2 style="color:#fff;margin-top:0;">עדכוני אבטחה</h2><p style="color:#d1d5db;line-height:1.7;"><span class="sig-cursor-target"></span>עיצוב כהה שומר על העיניים.</p></div></div>`
                },
                {
                    id: "biz_invoice",
                    name: "קבלה / חשבונית",
                    content: `<div class="sigura-block" data-sig-font="modern" style="background:#f3f4f6;padding:30px;"><div class="sig-editable" style="background:#fff;max-width:550px;margin:0 auto;padding:40px;border-radius:8px;border:1px solid #e5e7eb;font-family:'Assistant', sans-serif;"><table width="100%"><tr><td><h2 style="margin:0;color:#111;">קבלה</h2></td><td align="left" style="color:#666;">#INV-2024</td></tr></table><hr style="border:0;border-top:1px solid #eee;margin:20px 0;"><div style="font-size:24px;color:#10b981;font-weight:bold;">₪450.00</div><p style="color:#4b5563;"><span class="sig-cursor-target"></span>תודה על התשלום.</p></div></div>`
                },
                {
                    id: "biz_meeting",
                    name: "זימון פגישה",
                    content: `<div class="sigura-block" data-sig-font="modern" style="padding:40px 20px;background:#fff;"><div class="sig-editable" style="max-width:500px;margin:0 auto;border:1px solid #e2e8f0;border-radius:16px;padding:30px;text-align:center;font-family:'Assistant', sans-serif;"><div style="background:#eff6ff;width:60px;height:60px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;margin:0 auto 20px auto;color:#2563eb;font-size:24px;">📅</div><h2 style="margin:0 0 10px 0;color:#1e293b;">הזמנה לפגישה</h2><p style="color:#64748b;margin-bottom:25px;">יום שלישי, 17 דצמבר • 10:00</p><div style="text-align:right;background:#f8fafc;padding:20px;border-radius:8px;margin-bottom:20px;color:#334155;"><span class="sig-cursor-target"></span>נשמח לראותך.</div><a href="#" style="background:#0f172a;color:#fff;padding:12px 25px;border-radius:6px;text-decoration:none;font-size:14px;display:inline-block;">אישור הגעה</a></div></div>`
                }
            ]
        },

        // 2. שיווק ומכירות
        marketing: {
            label: "🚀 שיווק ומכירות",
            items: [
                {
                    id: "mkt_flash_sale",
                    name: "מבצע בזק",
                    content: `<div class="sigura-block" data-sig-font="modern" style="background:#fff1f2;padding:40px;"><div class="sig-editable" style="background:#fff;max-width:600px;margin:0 auto;border-radius:16px;overflow:hidden;box-shadow:0 20px 25px -5px rgba(0,0,0,0.1);text-align:center;font-family:'Assistant', sans-serif;"><div style="background:#e11d48;padding:15px;color:#fff;font-weight:bold;letter-spacing:2px;">לזמן מוגבל</div><div style="padding:40px;"><h1 style="font-size:48px;color:#be123c;margin:0;line-height:1;">30%</h1><h2 style="color:#1f2937;margin-top:10px;">הנחה על כל האתר</h2><p style="color:#4b5563;font-size:18px;margin:20px 0;"><span class="sig-cursor-target"></span>המבצע מסתיים בחצות!</p></div></div></div>`
                },
                {
                    id: "mkt_product_launch",
                    name: "השקת מוצר",
                    content: `<div class="sigura-block" data-sig-font="modern" style="background:#f5f3ff;padding:40px;"><div class="sig-editable" style="background:#ffffff;max-width:600px;margin:0 auto;border-radius:20px;padding:0;overflow:hidden;box-shadow:0 10px 15px rgba(0,0,0,0.05);font-family:'Assistant', sans-serif;"><div style="background:linear-gradient(135deg, #7c3aed, #4f46e5);padding:50px 30px;text-align:center;"><h1 style="color:#ffffff;margin:0;font-size:32px;">משהו חדש הגיע</h1></div><div style="padding:40px;color:#4b5563;line-height:1.7;"><h3 style="color:#5b21b6;margin-top:0;">הכירו את הדור הבא</h3><p><span class="sig-cursor-target"></span>אנחנו נרגשים להציג בפניכם את הפיצ'ר שכולם חיכו לו.</p></div></div></div>`
                },
                {
                    id: "mkt_newsletter",
                    name: "ניוזלטר מעוצב",
                    content: `<div class="sigura-block" data-sig-font="modern" style="background:#fff;padding:20px;"><div class="sig-editable" style="max-width:600px;margin:0 auto;font-family:'Assistant', sans-serif;"><div style="border-bottom:4px solid #0ea5e9;padding-bottom:10px;margin-bottom:30px;"><span style="font-size:24px;font-weight:800;color:#0f172a;">WEEKLY</span> <span style="color:#0ea5e9;">UPDATE</span></div><h2 style="margin-top:0;color:#334155;">סיכום השבוע</h2><p style="color:#475569;line-height:1.7;"><span class="sig-cursor-target"></span>תוכן הניוזלטר...</p></div></div>`
                },
                {
                    id: "mkt_gradient_btn",
                    name: "הנעה לפעולה",
                    content: `<div class="sigura-block" data-sig-font="modern" style="padding:50px;text-align:center;"><div class="sig-editable" style="max-width:500px;margin:0 auto;font-family:'Assistant', sans-serif;"><h1 style="background: -webkit-linear-gradient(45deg, #FF512F, #DD2476);-webkit-background-clip: text;-webkit-text-fill-color: transparent;font-size:36px;margin-bottom:10px;font-weight:bold;">אל תחכה למחר</h1><p style="color:#666;font-size:18px;margin-bottom:30px;"><span class="sig-cursor-target"></span>ההצעה תקפה ל-24 שעות.</p><a href="#" style="background: linear-gradient(45deg, #FF512F, #DD2476);color:#fff;padding:15px 40px;border-radius:50px;text-decoration:none;font-weight:bold;box-shadow:0 10px 20px rgba(221,36,118,0.3);display:inline-block;">התחל עכשיו חינם</a></div></div>`
                },
                {
                    id: "mkt_review",
                    name: "הוכחה חברתית",
                    content: `<div class="sigura-block" data-sig-font="modern" style="background:#fdfce7;padding:40px;"><div class="sig-editable" style="background:#fff;max-width:500px;margin:0 auto;border-radius:12px;padding:40px;text-align:center;box-shadow:0 4px 6px rgba(0,0,0,0.05);font-family:'Assistant', sans-serif;"><div style="color:#eab308;font-size:24px;margin-bottom:15px;">★★★★★</div><h3 style="margin:0 0 15px 0;color:#422006;">"שירות יוצא מן הכלל"</h3><p style="color:#713f12;font-style:italic;line-height:1.6;"><span class="sig-cursor-target"></span>"ממש נהניתי מהחוויה."</p><div style="margin-top:20px;font-weight:bold;color:#a16207;">- דנה כהן, תל אביב</div></div></div>`
                }
            ]
        },

        // 3. תורני וקודש
        torah: {
            label: "🕍 תורני וקודש",
            items: [
                {
                    id: "torah_parasha",
                    name: "דף פרשת שבוע",
                    content: `<div class="sigura-block" data-sig-font="torah" style="background:#fcfaf5;padding:30px;"><div class="sig-editable" style="background:#fff;max-width:600px;margin:0 auto;border:double 4px #b38728;padding:30px;text-align:center;font-family:'Frank Ruhl Libre', serif;"><div style="color:#b38728;font-size:18px;margin-bottom:10px;">בס"ד</div><h1 style="color:#3e2723;margin:0;font-size:32px;border-bottom:1px solid #e0e0e0;padding-bottom:15px;display:inline-block;">פרשת השבוע</h1><div style="margin-top:25px;font-size:20px;line-height:1.6;color:#2c1810;text-align:right;"><span class="sig-cursor-target"></span><strong>וורט קצר לשולחן שבת:</strong><br>כאן ניתן לכתוב את הרעיון המרכזי.</div><div style="margin-top:30px;color:#b38728;font-size:16px;">שבת שלום ומבורך!</div></div></div>`
                },
                {
                    id: "torah_halacha",
                    name: "הלכה יומית",
                    content: `<div class="sigura-block" data-sig-font="modern" style="padding:20px;"><div class="sig-editable" style="background:#f1f8e9;max-width:600px;margin:0 auto;border-right:6px solid #558b2f;padding:25px;border-radius:8px 0 0 8px;font-family:'Assistant', sans-serif;"><div style="display:flex;align-items:center;margin-bottom:15px;"><span style="font-size:24px;margin-left:10px;">📚</span><strong style="font-size:20px;color:#2e7d32;">הלכה יומית</strong></div><div style="color:#33691e;font-size:18px;line-height:1.6;"><span class="sig-cursor-target"></span>הלכות לשון הרע: מותר לדבר לשון הרע על המחלוקת...</div></div></div>`
                },
                {
                    id: "torah_mazal_tov",
                    name: "מזל טוב",
                    content: `<div class="sigura-block" data-sig-font="torah" style="background:#fff;padding:40px;"><div class="sig-editable" style="background-image: linear-gradient(#fff, #fff), linear-gradient(to right, #bf953f, #fcf6ba, #bf953f);background-origin: border-box;background-clip: content-box, border-box;border: 2px solid transparent;border-radius: 10px;padding: 40px;max-width:550px;margin:0 auto;text-align:center;font-family:'Frank Ruhl Libre', serif;"><h1 style="color:#b38728;font-size:42px;margin:0 0 10px 0;">מזל טוב!</h1><div style="font-size:24px;color:#555;margin-bottom:20px;">לרגל השמחה הגדולה</div><p style="font-size:18px;line-height:1.6;color:#333;"><span class="sig-cursor-target"></span>יהי רצון שיזכו לבנות בית נאמן בישראל.</p></div></div>`
                },
                {
                    id: "torah_mourning",
                    name: "מודעת אבל",
                    content: `<div class="sigura-block" data-sig-font="torah" style="padding:40px;"><div class="sig-editable" style="border:4px solid #000;padding:40px;max-width:600px;margin:0 auto;text-align:center;background:#fff;font-family:'Assistant', serif;"><h2 style="margin:0 0 20px 0;font-size:36px;font-weight:bold;color:#000;">ברוך דיין האמת</h2><p style="font-size:22px;line-height:1.6;margin:0;color:#111;"><span class="sig-cursor-target"></span>בצער רב וביגון קודר אנו מודיעים על פטירתו של...</p><div style="margin-top:30px;font-weight:bold;font-size:18px;">המשפחה האבלה</div></div></div>`
                },
                {
                    id: "torah_donation",
                    name: "תרומה למוסד",
                    content: `<div class="sigura-block" data-sig-font="torah" style="background:#fffbf0;padding:40px;"><div class="sig-editable" style="max-width:600px;margin:0 auto;text-align:center;border:1px solid #e6dbb9;padding:30px;border-radius:8px;background:#fff;font-family:'Frank Ruhl Libre', serif;"><h2 style="color:#856404;border-bottom:2px solid #e6dbb9;display:inline-block;padding-bottom:10px;">שותפות בקדושה</h2><p style="font-size:18px;color:#5d4037;line-height:1.8;"><span class="sig-cursor-target"></span>"עץ חיים היא למחזיקים בה"<br>אנו פונים אליכם בבקשה לקחת חלק בהחזקת התורה.</p><br><a href="#" style="background:#856404;color:#fff;text-decoration:none;padding:10px 30px;border-radius:4px;font-weight:bold;display:inline-block;">לתרומה מאובטחת</a></div></div>`
                }
            ]
        },

        // 4. חגים ומועדים
        holidays: {
            label: "🍷 חגים ומועדים",
            items: [
                {
                    id: "hol_shabbat_times",
                    name: "זמני כניסת שבת",
                    content: `<div class="sigura-block" data-sig-font="torah" style="background:#f8f9fa;padding:30px;"><div class="sig-editable" style="background:#fff;max-width:500px;margin:0 auto;border:1px solid #e9ecef;border-radius:8px;box-shadow:0 4px 12px rgba(0,0,0,0.05);padding:20px;text-align:center;font-family:'Assistant', sans-serif;"><h2 style="color:#1e293b;margin:0 0 10px 0;font-size:24px;font-weight:bold;">שבת שלום</h2><div style="font-size:16px;color:#64748b;margin-bottom:20px;">פרשת <span class="sig-cursor-target"></span>...</div><table width="100%" style="border-collapse:collapse;margin:20px 0;"><tr style="border-bottom:1px solid #eee;"><td style="padding:10px;text-align:right;">🕯️ כניסת שבת:</td><td style="padding:10px;text-align:left;font-weight:bold;">16:30</td></tr><tr style="border-bottom:1px solid #eee;"><td style="padding:10px;text-align:right;">✨ צאת שבת:</td><td style="padding:10px;text-align:left;font-weight:bold;">17:42</td></tr></table><div style="font-size:14px;color:#94a3b8;">זמנים לירושלים</div></div></div>`
                },
                {
                    id: "hol_rosh_chodesh",
                    name: "ראש חודש",
                    content: `<div class="sigura-block" data-sig-font="torah" style="background:#fff;padding:40px;"><div class="sig-editable" style="border:2px solid #b38728;border-radius:50px 50px 0 0;padding:40px;text-align:center;max-width:500px;margin:0 auto;background:linear-gradient(to bottom, #fffdf5, #fff);font-family:'Frank Ruhl Libre', serif;"><div style="font-size:30px;">🌒</div><h1 style="color:#b38728;margin:10px 0;font-weight:bold;">חודש טוב ומבורך!</h1><p style="font-size:18px;line-height:1.6;color:#5d4037;"><span class="sig-cursor-target"></span>יהי רצון שיהיה חודש זה מלא בבשורות טובות.</p></div></div>`
                },
                {
                    id: "hol_generic_festive",
                    name: "איחול חג חגיגי",
                    content: `<div class="sigura-block" data-sig-font="elegant" style="background:radial-gradient(circle, #fce4ec, #f8bbd0);padding:40px;"><div class="sig-editable" style="background:rgba(255,255,255,0.9);max-width:550px;margin:0 auto;border-radius:12px;padding:40px;text-align:center;box-shadow:0 8px 32px rgba(0,0,0,0.1);font-family:'Assistant', sans-serif;"><h1 style="color:#880e4f;margin:0;font-size:42px;font-weight:800;">חג שמח!</h1><div style="height:4px;width:60px;background:#e91e63;margin:20px auto;"></div><p style="font-size:18px;color:#4a148c;line-height:1.6;"><span class="sig-cursor-target"></span>מאחלים לכם ולבני משפחתכם חג מלא באור.</p></div></div>`
                },
                {
                    id: "hol_chanukah",
                    name: "חנוכה / אור",
                    content: `<div class="sigura-block" data-sig-font="modern" style="background:#1a202c;padding:40px;"><div class="sig-editable" style="border:1px solid #fbbf24;box-shadow:0 0 15px rgba(251,191,36,0.3);max-width:600px;margin:0 auto;padding:30px;border-radius:8px;color:#fff;text-align:center;font-family:'Assistant', sans-serif;"><div style="font-size:40px;margin-bottom:10px;">🕎</div><h2 style="color:#fbbf24;text-shadow:0 0 10px #fbbf24;font-weight:bold;">באנו חושך לגרש</h2><p style="color:#cbd5e0;font-size:18px;line-height:1.7;"><span class="sig-cursor-target"></span>האור הקטן מנצח את החושך הגדול. חג אורים שמח!</p></div></div>`
                },
                {
                    id: "hol_passover",
                    name: "פסח / אביב",
                    content: `<div class="sigura-block" data-sig-font="elegant" style="background:#f0fff4;padding:40px;"><div class="sig-editable" style="background:#fff;max-width:550px;margin:0 auto;border:1px solid #bbf7d0;border-radius:24px;padding:40px;position:relative;font-family:'Assistant', sans-serif;"><div style="position:absolute;top:-20px;right:20px;font-size:40px;">🌿</div><h2 style="color:#15803d;margin-top:10px;font-weight:bold;">חג החירות</h2><p style="color:#166534;line-height:1.8;"><span class="sig-cursor-target"></span>זמן של התחדשות ופריחה.</p></div></div>`
                },
                {
                    id: "hol_shana_tova",
                    name: "שנה טובה",
                    content: `<div class="sigura-block" data-sig-font="elegant" style="background:#fff;padding:40px;"><div class="sig-editable" style="background:#fff;max-width:500px;margin:0 auto;border:2px solid #d4af37;padding:30px;text-align:center;font-family:'Frank Ruhl Libre', serif;"><div style="font-size:40px;margin-bottom:15px;">🍎🍯</div><h1 style="color:#d4af37;margin:0;font-weight:bold;">שנה טובה ומתוקה</h1><p style="color:#555;font-size:18px;margin-top:20px;"><span class="sig-cursor-target"></span>שתהיה שנה של שגשוג.</p></div></div>`
                }
            ]
        },

        // 5. משרד ו-HR
        office: {
            label: "🏢 משרד ו-HR",
            items: [
                {
                    id: "off_welcome",
                    name: "ברוך הבא לצוות",
                    content: `<div class="sigura-block" data-sig-font="modern" style="background:#eff6ff;padding:40px;"><div class="sig-editable" style="background:#fff;max-width:600px;margin:0 auto;border-radius:12px;overflow:hidden;box-shadow:0 10px 15px -3px rgba(0,0,0,0.1);font-family:'Assistant', sans-serif;"><div style="background:#3b82f6;height:10px;"></div><div style="padding:40px;text-align:center;"><h2 style="color:#1e40af;margin-top:0;font-weight:bold;">ברוכים הבאים לצוות! 👋</h2><p style="color:#4b5563;font-size:16px;line-height:1.6;"><span class="sig-cursor-target"></span>שמחים שאתה מצטרף אלינו למסע.</p></div></div></div>`
                },
                {
                    id: "off_ooo",
                    name: "מחוץ למשרד",
                    content: `<div class="sigura-block" data-sig-font="clean" style="padding:30px;background:#fff;"><div class="sig-editable" style="max-width:550px;margin:0 auto;border:1px solid #e2e8f0;border-radius:8px;padding:30px;background:#f8fafc;font-family:'Assistant', sans-serif;"><div style="display:flex;align-items:center;margin-bottom:20px;"><span style="font-size:24px;background:#e2e8f0;padding:10px;border-radius:50%;margin-left:15px;">✈️</span><div><h3 style="margin:0;color:#334155;font-weight:bold;">מחוץ למשרד</h3><span style="font-size:12px;color:#64748b;">מענה אוטומטי</span></div></div><p style="color:#334155;line-height:1.6;"><span class="sig-cursor-target"></span>תודה על המייל. אני בחופשה...</p></div></div>`
                },
                {
                    id: "off_job",
                    name: "הצעת עבודה",
                    content: `<div class="sigura-block" data-sig-font="modern" style="background:#fff;padding:20px;"><div class="sig-editable" style="max-width:600px;margin:0 auto;border-left:4px solid #8b5cf6;padding-left:20px;font-family:'Assistant', sans-serif;"><h4 style="color:#8b5cf6;margin:0;text-transform:uppercase;letter-spacing:1px;font-size:12px;font-weight:bold;">We are hiring</h4><h1 style="margin:10px 0;color:#111;font-weight:bold;font-size:26px;">דרוש/ה מנהל/ת פרויקטים</h1><p style="color:#444;line-height:1.6;"><span class="sig-cursor-target"></span>מחפשים שחקן נשמה.</p><a href="#" style="background:#8b5cf6;color:#fff;text-decoration:none;padding:8px 16px;border-radius:4px;font-size:14px;display:inline-block;margin-top:10px;font-weight:bold;">להגשת מועמדות</a></div></div>`
                },
                {
                    id: "off_checklist",
                    name: "צ'ק ליסט שבועי",
                    content: `<div class="sigura-block" data-sig-font="clean" style="padding:30px;background:#fff;"><div class="sig-editable" style="max-width:500px;margin:0 auto;background:#fff;border:1px solid #d1d5db;border-radius:6px;padding:0;font-family:'Assistant', sans-serif;"><div style="background:#f3f4f6;padding:15px;border-bottom:1px solid #d1d5db;font-weight:bold;color:#374151;">🎯 יעדים לשבוע הקרוב</div><div style="padding:20px;"><div style="display:flex;align-items:center;margin-bottom:10px;color:#4b5563;"><span style="color:#10b981;margin-left:10px;font-weight:bold;">✔</span> <span class="sig-cursor-target"></span>סיום דוח רבעוני</div></div></div></div>`
                },
                {
                    id: "off_kudos",
                    name: "פרגון לעובד",
                    content: `<div class="sigura-block" data-sig-font="modern" style="background:linear-gradient(120deg, #84fab0 0%, #8fd3f4 100%);padding:40px;"><div class="sig-editable" style="background:rgba(255,255,255,0.8);backdrop-filter:blur(5px);max-width:500px;margin:0 auto;border-radius:16px;padding:30px;text-align:center;font-family:'Assistant', sans-serif;"><div style="font-size:50px;">🏆</div><h2 style="color:#005c97;margin:10px 0;font-weight:bold;">עובד/ת המצטיין/ת</h2><p style="font-size:18px;color:#333;font-weight:600;"><span class="sig-cursor-target"></span>כל הכבוד!</p></div></div>`
                }
            ]
        },

        // 6. איחולים ואישי
        personal: {
            label: "🎈 איחולים ואישי",
            items: [
                {
                    id: "pers_birthday",
                    name: "יום הולדת",
                    content: `<div class="sigura-block" data-sig-font="modern" style="background:#fff0f5;padding:40px;"><div class="sig-editable" style="background:#fff;max-width:500px;margin:0 auto;border-radius:20px;padding:30px;text-align:center;box-shadow:0 8px 15px rgba(255,105,180,0.2);border:2px dashed #ff69b4;font-family:'Assistant', sans-serif;"><div style="font-size:50px;">🎂</div><h1 style="color:#d63384;margin:10px 0;font-weight:bold;font-size:32px;">יום הולדת שמח!</h1><p style="color:#888;font-size:18px;"><span class="sig-cursor-target"></span>מזל טוב!</p></div></div>`
                },
                {
                    id: "pers_thank_you",
                    name: "תודה רבה",
                    content: `<div class="sigura-block" data-sig-font="elegant" style="background:#fff;padding:30px;"><div class="sig-editable" style="max-width:600px;margin:0 auto;background:#fdf2f8;padding:40px;border-radius:12px;text-align:center;font-family:'Assistant', sans-serif;"><h2 style="color:#be185d;font-size:40px;margin:0;font-weight:bold;">Thank You</h2><p style="color:#9d174d;font-size:18px;line-height:1.6;margin-top:20px;"><span class="sig-cursor-target"></span>תודה רבה!</p></div></div>`
                },
                {
                    id: "pers_coffee",
                    name: "הזמנה לקפה",
                    content: `<div class="sigura-block" data-sig-font="modern" style="padding:40px;background:#f5f5f4;"><div class="sig-editable" style="background:#fff;max-width:400px;margin:0 auto;padding:0;border-radius:8px;overflow:hidden;box-shadow:0 4px 6px rgba(0,0,0,0.1);font-family:'Assistant', sans-serif;"><div style="height:100px;background:#78350f;display:flex;align-items:center;justify-content:center;color:#fff;font-size:40px;">☕</div><div style="padding:30px;text-align:center;"><h3 style="margin-top:0;color:#444;font-weight:bold;">זמן לקפה?</h3><p style="color:#666;"><span class="sig-cursor-target"></span>בוא נשב, נדבר.</p></div></div></div>`
                },
                {
                    id: "pers_shabbat",
                    name: "שבת שלום",
                    content: `<div class="sigura-block" data-sig-font="clean" style="background:linear-gradient(to bottom, #e0f7fa, #fff);padding:40px;"><div class="sig-editable" style="max-width:550px;margin:0 auto;text-align:center;color:#006064;font-family:'Assistant', sans-serif;"><div style="font-size:40px;margin-bottom:10px;">🕯️🕯️</div><h1 style="margin:0;font-weight:bold;font-size:30px;">שבת שלום</h1><p style="font-size:18px;margin-top:15px;line-height:1.6;"><span class="sig-cursor-target"></span>שתהיה שבת של מנוחה.</p></div></div>`
                }
            ]
        },

        // 7. יוקרתי
        elegant: {
            label: "💎 יוקרתי ואישי",
            items: [
                {
                    id: "ele_gold_frame",
                    name: "מסגרת זהב",
                    content: `<div class="sigura-block" data-sig-font="elegant" style="background:#1a1a1a;padding:40px;"><div class="sig-editable" style="background:#000;max-width:550px;margin:0 auto;border:1px solid #d4af37;padding:50px;color:#fff;text-align:center;font-family:'Frank Ruhl Libre', serif;"><div style="color:#d4af37;letter-spacing:3px;font-size:12px;margin-bottom:20px;font-family:sans-serif;">INVITATION</div><h1 style="color:#fcf6ba;font-weight:normal;margin:0 0 20px 0;font-size:36px;">הזמנה אישית</h1><div style="width:50px;height:1px;background:#d4af37;margin:0 auto 30px auto;"></div><p style="color:#dcdcdc;line-height:1.8;font-size:18px;"><span class="sig-cursor-target"></span>מוזמנים...</p></div></div>`
                },
                {
                    id: "ele_soft_cloud",
                    name: "ענן רך",
                    content: `<div class="sigura-block" data-sig-font="modern" style="background:linear-gradient(to bottom, #f0f9ff, #e0f2fe);padding:50px 20px;"><div class="sig-editable" style="background:rgba(255,255,255,0.9);backdrop-filter:blur(10px);max-width:580px;margin:0 auto;border-radius:24px;padding:40px;box-shadow:0 8px 32px rgba(31,38,135,0.1);font-family:'Assistant', sans-serif;"><h2 style="color:#0c4a6e;text-align:center;font-weight:800;font-size:28px;">בוקר טוב</h2><p style="color:#334155;text-align:center;line-height:1.8;"><span class="sig-cursor-target"></span>יום נפלא.</p></div></div>`
                },
                {
                    id: "ele_serif_letter",
                    name: "מכתב קלאסי",
                    content: `<div class="sigura-block" data-sig-font="elegant" style="background:#fdfbf7;padding:50px;"><div class="sig-editable" style="max-width:600px;margin:0 auto;color:#2c2c2c;font-family:'Frank Ruhl Libre', serif;"><div style="font-size:40px;line-height:1;margin-bottom:10px;">”</div><p style="font-size:20px;line-height:1.8;margin-top:-20px;"><span class="sig-cursor-target"></span>מכתב מעוצב...</p><div style="margin-top:40px;border-top:1px solid #d1d1d1;padding-top:20px;font-style:italic;">בכבוד רב,</div></div></div>`
                },
                {
                    id: "ele_botanical",
                    name: "בוטני ירוק",
                    content: `<div class="sigura-block" data-sig-font="elegant" style="background:#fff;padding:20px;"><div class="sig-editable" style="max-width:600px;margin:0 auto;border:1px solid #dcfce7;border-radius:0 40px 0 40px;padding:40px;background:#f0fdf4;font-family:'Assistant', sans-serif;"><h2 style="color:#166534;font-weight:bold;font-size:24px;">צמיחה והתחדשות</h2><p style="color:#14532d;line-height:1.7;"><span class="sig-cursor-target"></span>כמו הטבע...</p></div></div>`
                },
                {
                    id: "ele_monogram",
                    name: "מונוגרמה",
                    content: `<div class="sigura-block" data-sig-font="elegant" style="padding:40px;text-align:center;"><div class="sig-editable" style="max-width:500px;margin:0 auto;font-family:'Frank Ruhl Libre', serif;"><div style="width:60px;height:60px;background:#000;color:#fff;border-radius:50%;line-height:60px;font-size:24px;margin:0 auto 30px auto;">M</div><h2 style="font-weight:normal;letter-spacing:2px;font-size:18px;text-transform:uppercase;font-family:sans-serif;">Memo</h2><hr style="width:30px;border:0;border-top:2px solid #000;margin:20px auto;"><p style="color:#444;line-height:1.8;font-size:18px;"><span class="sig-cursor-target"></span>תזכיר קצר.</p></div></div>`
                }
            ]
        },

        // 8. תוכן וקריאייטיב
        creative: {
            label: "💡 תוכן וקריאייטיב",
            items: [
                {
                    id: "cre_tip",
                    name: "טיפ יומי",
                    content: `<div class="sigura-block" data-sig-font="modern" style="padding:30px;"><div class="sig-editable" style="background:#fffbeb;border:2px solid #fcd34d;border-radius:12px;padding:20px;max-width:500px;margin:0 auto;display:flex;font-family:'Assistant', sans-serif;"><div style="font-size:30px;margin-left:20px;">💡</div><div><h3 style="margin:0 0 5px 0;color:#92400e;font-weight:bold;">הידעת?</h3><p style="margin:0;color:#b45309;line-height:1.5;"><span class="sig-cursor-target"></span>טיפ מעניין...</p></div></div></div>`
                },
                {
                    id: "cre_video",
                    name: "קישור לוידאו",
                    content: `<div class="sigura-block" data-sig-font="modern" style="background:#000;padding:40px;"><div class="sig-editable" style="max-width:550px;margin:0 auto;background:#222;border-radius:8px;overflow:hidden;font-family:'Assistant', sans-serif;"><div style="background:#333;height:200px;display:flex;align-items:center;justify-content:center;color:#fff;font-size:60px;">▶</div><div style="padding:25px;color:#fff;"><h2 style="margin-top:0;font-weight:bold;">הפרק החדש</h2><p style="color:#aaa;line-height:1.6;"><span class="sig-cursor-target"></span>שיחה צפופה...</p><a href="#" style="color:#fff;text-decoration:underline;font-weight:bold;">לצפייה לחץ כאן</a></div></div></div>`
                },
                {
                    id: "cre_quote",
                    name: "ציטוט השראה",
                    content: `<div class="sigura-block" data-sig-font="elegant" style="padding:50px;text-align:center;"><div class="sig-editable" style="max-width:600px;margin:0 auto;font-family:'Frank Ruhl Libre', serif;"><span style="font-size:80px;line-height:0.5;color:#ddd;">“</span><h2 style="font-size:28px;color:#333;font-weight:300;font-style:italic;margin:20px 0;"><span class="sig-cursor-target"></span>ציטוט השראה...</h2><div style="width:40px;height:2px;background:#000;margin:20px auto;"></div><p style="color:#666;font-size:14px;letter-spacing:1px;text-transform:uppercase;font-family:sans-serif;">שם המחבר</p></div></div>`
                },
                {
                    id: "cre_top5",
                    name: "רשימת טופ 5",
                    content: `<div class="sigura-block" data-sig-font="modern" style="padding:30px;background:#fdf2f8;"><div class="sig-editable" style="background:#fff;max-width:500px;margin:0 auto;padding:30px;border-radius:16px;box-shadow:0 4px 6px rgba(236,72,153,0.1);font-family:'Assistant', sans-serif;"><h2 style="color:#be185d;text-align:center;margin-bottom:20px;font-weight:bold;">🔥 ה-5 הכי חמים</h2><div style="border-bottom:1px solid #fce7f3;padding:10px 0;"><strong style="color:#db2777;">1.</strong> <span class="sig-cursor-target"></span>המלצה ראשונה</div><div style="border-bottom:1px solid #fce7f3;padding:10px 0;"><strong style="color:#db2777;">2.</strong> המלצה שניה</div></div></div>`
                },
                {
                    id: "cre_qa",
                    name: "שאלות ותשובות",
                    content: `<div class="sigura-block" data-sig-font="clean" style="padding:30px;"><div class="sig-editable" style="max-width:550px;margin:0 auto;font-family:'Assistant', sans-serif;"><div style="background:#0f172a;color:#fff;padding:15px 20px;border-radius:8px 8px 0 0;font-weight:bold;">ש: <span class="sig-cursor-target"></span>איך מצטרפים?</div><div style="background:#f1f5f9;color:#334155;padding:20px;border-radius:0 0 8px 8px;line-height:1.6;border:1px solid #cbd5e1;border-top:none;"><strong>ת:</strong> התשובה פשוטה...</div></div></div>`
                }
            ]
        },

        // 9. קהילה וחינוך
        community: {
            label: "🤝 קהילה וחינוך",
            items: [
                {
                    id: "com_notice",
                    name: "לוח מודעות",
                    content: `<div class="sigura-block" data-sig-font="modern" style="padding:40px;background:#fefce8;"><div class="sig-editable" style="background:#fef9c3;max-width:500px;margin:0 auto;padding:20px;border:1px solid #fde047;box-shadow:5px 5px 0px rgba(0,0,0,0.1);font-family:'Assistant', sans-serif;"><div style="text-align:center;font-weight:bold;color:#854d0e;border-bottom:2px dashed #ca8a04;padding-bottom:10px;margin-bottom:15px;">📌 מודעה לקהילה</div><p style="color:#713f12;font-size:16px;line-height:1.6;"><span class="sig-cursor-target"></span>הודעה חשובה...</p></div></div>`
                },
                {
                    id: "com_school",
                    name: "עדכון כיתתי",
                    content: `<div class="sigura-block" data-sig-font="hand" style="padding:30px;"><div class="sig-editable" style="background:#fff;border:2px solid #3b82f6;border-radius:10px;max-width:550px;margin:0 auto;background-image:linear-gradient(#e5e7eb 1px, transparent 1px);background-size:100% 30px;font-family:'Assistant', sans-serif;"><div style="background:#3b82f6;color:#fff;padding:10px;text-align:center;font-weight:bold;">הורים יקרים</div><div style="padding:0 30px 30px 30px;line-height:30px;font-size:18px;color:#1d4ed8;"><br><span class="sig-cursor-target"></span>הודעה מהמורה...</div></div></div>`
                },
                {
                    id: "com_lost",
                    name: "השבת אבידה",
                    content: `<div class="sigura-block" data-sig-font="modern" style="padding:30px;background:#fff;"><div class="sig-editable" style="max-width:500px;margin:0 auto;border:2px dashed #ef4444;border-radius:12px;padding:30px;text-align:center;background:#fef2f2;font-family:'Assistant', sans-serif;"><h2 style="color:#dc2626;margin-top:0;font-weight:bold;">❓ אבד כלב / חפץ</h2><p style="color:#991b1b;font-size:16px;"><span class="sig-cursor-target"></span>פרטים כאן...</p></div></div>`
                },
                {
                    id: "com_fund",
                    name: "מד התרמה",
                    content: `<div class="sigura-block" data-sig-font="modern" style="padding:40px;background:#fff;"><div class="sig-editable" style="max-width:550px;margin:0 auto;text-align:center;font-family:'Assistant', sans-serif;"><h2 style="color:#111;font-weight:bold;font-size:22px;">הגענו ל-80% מהיעד!</h2><div style="background:#e5e7eb;height:20px;border-radius:10px;margin:20px 0;overflow:hidden;"><div style="width:80%;background:#10b981;height:100%;"></div></div><p style="color:#4b5563;"><span class="sig-cursor-target"></span>תודה לכולם.</p></div></div>`
                },
                {
                    id: "com_volunteer",
                    name: "דרושים מתנדבים",
                    content: `<div class="sigura-block" data-sig-font="modern" style="padding:30px;background:#f0fdf4;"><div class="sig-editable" style="max-width:500px;margin:0 auto;display:flex;align-items:center;font-family:'Assistant', sans-serif;"><div style="font-size:50px;margin-left:20px;">🤝</div><div><h3 style="margin:0;color:#15803d;font-weight:bold;">בואו לעשות טוב</h3><p style="color:#166534;margin-top:5px;"><span class="sig-cursor-target"></span>זקוקים למתנדבים.</p></div></div></div>`
                }
            ]
        },

        // 10. אבסטרקטי ומודרני
        abstract: {
            label: "✨ מודרני ואבסטרקטי",
            items: [
                {
                    id: "abs_glass",
                    name: "Glassmorphism",
                    content: `<div class="sigura-block" data-sig-font="modern" style="background:linear-gradient(45deg, #ff9a9e 0%, #fad0c4 99%, #fad0c4 100%);padding:50px;"><div class="sig-editable" style="background:rgba(255, 255, 255, 0.25);box-shadow:0 8px 32px 0 rgba(31, 38, 135, 0.37);backdrop-filter:blur(4px);border-radius:10px;border:1px solid rgba(255, 255, 255, 0.18);max-width:500px;margin:0 auto;padding:40px;color:#fff;text-shadow:0 1px 2px rgba(0,0,0,0.1);font-family:'Assistant', sans-serif;"><h2 style="margin-top:0;font-weight:bold;">שקיפות מודרנית</h2><p style="font-size:18px;"><span class="sig-cursor-target"></span>עיצוב טרנדי...</p></div></div>`
                },
                {
                    id: "abs_neu",
                    name: "Neumorphism",
                    content: `<div class="sigura-block" data-sig-font="modern" style="background:#e0e5ec;padding:50px;"><div class="sig-editable" style="background:#e0e5ec;max-width:500px;margin:0 auto;padding:40px;border-radius:30px;box-shadow:20px 20px 60px #bec3c9, -20px -20px 60px #ffffff;color:#4a4a4a;font-family:'Assistant', sans-serif;"><h2 style="margin-top:0;font-weight:bold;">רכות ונעימות</h2><p style="line-height:1.6;"><span class="sig-cursor-target"></span>עיצוב נקי...</p></div></div>`
                },
                {
                    id: "abs_neon_dark",
                    name: "סייבר פאנק",
                    content: `<div class="sigura-block" data-sig-font="modern" style="background:#050505;padding:40px;"><div class="sig-editable" style="max-width:550px;margin:0 auto;border:2px solid #0ff;padding:30px;box-shadow:0 0 10px #0ff, inset 0 0 10px #0ff;color:#0ff;text-align:center;font-family:monospace;"><h1 style="text-shadow:0 0 20px #0ff;margin:0;font-weight:bold;">SYSTEM UPDATE</h1><p style="margin-top:20px;color:#e0ffff;"><span class="sig-cursor-target"></span>העתיד כאן.</p></div></div>`
                },
                {
                    id: "abs_pastel_split",
                    name: "חצוי פסטל",
                    content: `<div class="sigura-block" data-sig-font="modern" style="padding:30px;background:#fff;"><div class="sig-editable" style="max-width:600px;margin:0 auto;display:flex;border-radius:12px;overflow:hidden;box-shadow:0 4px 10px rgba(0,0,0,0.05);font-family:'Assistant', sans-serif;"><div style="background:#ffedd5;width:30%;padding:30px;display:flex;align-items:center;justify-content:center;font-size:40px;">🌸</div><div style="background:#fff;width:70%;padding:30px;"><h3 style="margin:0 0 10px 0;color:#333;font-weight:bold;">כותרת צדדית</h3><p style="color:#666;margin:0;"><span class="sig-cursor-target"></span>טקסט כאן...</p></div></div></div>`
                },
                {
                    id: "abs_retro_type",
                    name: "מכונת כתיבה",
                    content: `<div class="sigura-block" data-sig-font="torah" style="background:#f3f3f3;padding:40px;"><div class="sig-editable" style="background:#fff;max-width:500px;margin:0 auto;padding:40px;box-shadow:5px 5px 0 #333;border:2px solid #333;font-family:'Courier New', monospace;"><h2 style="margin-top:0;text-decoration:underline;font-weight:bold;">תזכיר:</h2><p style="line-height:1.6;font-size:16px;"><span class="sig-cursor-target"></span>רטרו זה אופנה...</p></div></div>`
                }
            ]
        }
    }
};