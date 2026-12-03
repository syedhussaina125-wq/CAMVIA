from html import escape
from pathlib import Path

OUT = Path('docs/diagrams')
OUT.mkdir(parents=True, exist_ok=True)
INK = '#1e2a78'
MUTED = '#53698f'
BLUE = '#245fe0'
TEAL = '#08766e'
PAPER = '#f6fbff'
RULE = '#c9d9f2'


def box(x, y, title, detail='', focal=False, w=240, h=108):
    stroke = BLUE if focal else RULE
    fill = '#eaf2ff' if focal else '#ffffff'
    lines = [f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="8" fill="{fill}" stroke="{stroke}" stroke-width="{2 if focal else 1}"/>',
             f'<text x="{x+18}" y="{y+36}" fill="{INK}" font-size="15" font-weight="700">{escape(title)}</text>']
    for i, line in enumerate(detail.split('|')):
        lines.append(f'<text x="{x+18}" y="{y+62+i*18}" fill="{MUTED}" font-size="11">{escape(line)}</text>')
    return '\n'.join(lines)


def line(x1, y1, x2, y2, label=''):
    if x1 != x2 and y1 != y2:
        raise ValueError('Connectors must be orthogonal')
    result = f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{MUTED}" stroke-width="1.5" marker-end="url(#arrow)"/>'
    if label:
        if y1 == y2:
            cx = (x1+x2)/2
            result += f'<rect x="{cx-42}" y="{y1-15}" width="84" height="16" fill="{PAPER}"/><text x="{cx}" y="{y1-4}" text-anchor="middle" fill="{MUTED}" font-size="9" font-weight="700">{escape(label)}</text>'
    return result


def sheet(slug, title, kind, desc, svg, note):
    html = f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{escape(title)} · CAMVIA</title>
<link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>*{{box-sizing:border-box}}body{{margin:0;background:{PAPER};color:{INK};font-family:Montserrat,Arial,sans-serif;padding:40px 24px}}main{{max-width:1024px;margin:auto}}.eyebrow{{font-size:11px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:{MUTED};margin:0 0 12px}}h1{{font-size:30px;line-height:1.2;letter-spacing:-.03em;margin:0 0 12px}}.intro{{font-size:14px;line-height:1.55;color:{MUTED};margin:0 0 24px;max-width:750px}}.diagram-container{{width:100%;overflow-x:auto;border:1px solid {RULE};background:#fff;border-radius:8px}}svg{{display:block;width:100%;min-width:960px}}svg text{{font-family:Montserrat,Arial,sans-serif}}.note{{font-size:13px;color:{MUTED};line-height:1.6;border-top:1px solid {RULE};padding-top:16px;margin:20px 0 0}}@media print{{body{{padding:0}}.diagram-container{{overflow:visible}}svg{{min-width:0}}}}</style></head>
<body><main><p class="eyebrow">{escape(kind)} · CAMVIA school management</p><h1>{escape(title)}</h1><p class="intro">{escape(desc)}</p>
<div class="diagram-container"><svg viewBox="0 0 960 600" xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby="{slug}-title {slug}-desc">
<title id="{slug}-title">{escape(title)}</title><desc id="{slug}-desc">{escape(desc)}</desc>
<defs><marker id="arrow" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto"><polygon points="0 0,8 3,0 6" fill="{MUTED}"/></marker></defs>
<rect width="960" height="600" fill="{PAPER}"/>
{svg}
</svg></div><p class="note">{escape(note)}</p></main></body></html>'''
    (OUT / f'{slug}.html').write_text(html, encoding='utf-8')


def process(slug, title, desc, stages, note):
    # Two rows, read left-to-right then down and right-to-left.
    xs = [40, 360, 680, 680, 360, 40]
    ys = [88, 88, 88, 332, 332, 332]
    arrows = []
    for i in range(len(stages)-1):
        if i in (0, 1): arrows.append(line(xs[i]+240, ys[i]+54, xs[i+1]-8, ys[i+1]+54))
        elif i == 2: arrows.append(line(xs[i]+120, ys[i]+108, xs[i+1]+120, ys[i+1]-8))
        else: arrows.append(line(xs[i]-8, ys[i]+54, xs[i+1]+240, ys[i+1]+54))
    nodes = [box(xs[i], ys[i], stage[0], stage[1], focal=stage[2]) for i, stage in enumerate(stages)]
    number_labels = [f'<text x="{xs[i]+18}" y="{ys[i]-16}" fill="{MUTED}" font-size="11" font-weight="700">{i+1:02d}</text>' for i in range(len(stages))]
    sheet(slug, title, 'Process', desc, '\n'.join(arrows+nodes+number_labels), note)


def two_track(slug, title, desc, tracks, note):
    xs = [40, 360, 680]
    ys = [96, 344]
    parts = []
    for row, (label, stages) in enumerate(tracks):
        y = ys[row]
        parts.append(f'<text x="40" y="{y-18}" fill="{MUTED}" font-size="11" font-weight="700" letter-spacing="1">{escape(label.upper())}</text>')
        parts += [line(xs[i]+240, y+54, xs[i+1]-8, y+54) for i in range(2)]
        parts += [box(xs[i], y, stage[0], stage[1], focal=stage[2]) for i, stage in enumerate(stages)]
    parts.append(f'<line x1="40" y1="300" x2="920" y2="300" stroke="{RULE}"/>')
    sheet(slug, title, 'Process', desc, '\n'.join(parts), note)


sheet('01-system-map', 'How CAMVIA is organized', 'Architecture',
      'Role-specific workspaces connect school operations and family portals to one school-scoped data service.',
      '\n'.join([
        f'<path d="M 260,174 H 296 Q 304,174 304,182 V 264 Q 304,272 312,272 H 348" fill="none" stroke="{MUTED}" stroke-width="1.5" marker-end="url(#arrow)"/>',
        line(260,310,348,310),
        f'<path d="M 260,446 H 296 Q 304,446 304,438 V 356 Q 304,348 312,348 H 348" fill="none" stroke="{MUTED}" stroke-width="1.5" marker-end="url(#arrow)"/>',
        line(608,310,688,310),
        box(40,120,'Owner and principal','Setup, oversight, approvals',w=220),
        box(40,256,'Finance and teachers','Fees, classes, attendance',w=220),
        box(40,392,'Students and parents','ID, homework, reports',w=220),
        box(348,256,'CAMVIA workspaces','Role-scoped screens|and business rules',True,w=260),
        box(688,256,'Supabase','Auth, school data, storage|and protected functions',w=232),
        '<text x="348" y="92" fill="'+MUTED+'" font-size="11" font-weight="700">ONE SCHOOL · DIFFERENT PERMISSIONS</text>'
      ]),
      'Parent sign-in currently uses the student ID and the same student account PIN. It is not a separate parent identity.')

process('02-admissions-accounts','Admission to student account',
        'A reviewed application becomes a student record; the student ID then serves as the portal sign-in ID.',
        [('Registration link','Family submits an application',False),('Review queue','Staff edit and approve|or reject the application',True),('Student record','Approved admission creates|the learner record',False),('Account provisioning','Account is ensured for|the student',False),('Credentials','Student ID + generated|six-digit PIN',False),('Family portals','Student and parent use|the same credentials',False)],
        'Rejected applications remain in the recovery workflow. Existing student accounts can be backfilled from the owner account.')

sheet('03-attendance','How QR attendance works','Sequence',
      'Student scans update a class draft for staff review; teacher scans record teacher attendance directly.',
      '\n'.join([
        *[box(x,64,t,'',w=176,h=56) for x,t in [(32,'ID card'),(272,'Scanner'),(512,'Staff review'),(752,'School record')]],
        *[f'<line x1="{x+88}" y1="120" x2="{x+88}" y2="520" stroke="{RULE}" stroke-dasharray="5 5"/>' for x in [32,272,512,752]],
        line(120,180,360,180), line(360,244,600,244), line(600,308,840,308),
        line(120,390,360,390), line(360,454,840,454),
        '<text x="140" y="164" fill="'+MUTED+'" font-size="11">STUDENT QR</text>',
        '<text x="386" y="228" fill="'+MUTED+'" font-size="11">MARK PRESENT IN DRAFT</text>',
        '<text x="630" y="292" fill="'+MUTED+'" font-size="11">REVIEW, COMPLETE, SAVE</text>',
        '<text x="140" y="374" fill="'+MUTED+'" font-size="11">TEACHER QR</text>',
        '<text x="520" y="438" fill="'+MUTED+'" font-size="11">RECORD PRESENT DIRECTLY</text>',
      ]),
      'Invalid, replaced, inactive, unauthorized, or finalized student cards are rejected. Staff may also mark attendance manually.')

two_track('04-learning','Homework and exam workflow',
          'Homework and exams are separate teaching workflows with different publication points.',
          [('Homework',[('Teacher assignment','Class, due date, instructions|and optional file',False),('Student submission','Written response or file',False),('Teacher review','Feedback and score',True)]),
           ('Exams',[('Assessment draft','Subject, class, term|and maximum score',False),('Marks and checks','Teacher completes roster|and reviews scores',False),('Published report','Student and parent see|released results',False)])],
          'Homework submissions are reviewed by the teacher. Exam marks stay in draft until results are published.')

process('05-fees-communication','Fees and parent communication',
        'Staff record invoices and payments, then prepare follow-up messages that pass through approval.',
        [('Invoice','Single or bulk charges|for students',False),('Payment record','Staff record received|cash or other method',False),('Balance and alerts','Outstanding and overdue|amounts appear',False),('Message draft','Fee or general reminder|for a guardian',False),('Approval','Reviewer approves|or rejects the draft',True),('Manual delivery','Open WhatsApp or record|that staff sent it',False)],
        'CAMVIA records payments but does not process online payments. SMS and email delivery are manual in the current UI.')

two_track('06-notices-complaints','Announcements and complaints',
          'Notices move outward to selected audiences; complaints move inward to the relevant staff member.',
          [('Announcements',[('Principal or teacher','Principal: school, faculty,|class or account; teacher: class',True),('Audience rules','Recipients selected by|role and class scope',False),('Recipient view','Relevant notices appear|in family portals',False)]),
           ('Complaints',[('Student or teacher','Student: class teacher or|principal; teacher: principal',False),('Private routing','Complaint sent to|the chosen recipient',False),('Staff inbox','Authorized recipient|reviews the item',False)])],
          'Teachers can announce to their assigned class. Principal notices can target a wider school audience.')

process('07-year-progression','From one academic year to the next',
        'The owner checks blockers and class mappings before advancing students and optionally copying timetable lessons.',
        [('School setup','Classes, sections, subjects|teachers and periods',False),('Current timetable','Assigned lessons are|published for the year',False),('Progression preview','Map destinations; review|blockers and readiness',True),('Resolve blockers','Finish draft assessments|and review warnings',False),('Advance year','Promote or graduate|students by mapping',False),('New year setup','Optional lesson drafts;|review teachers, publish',False)],
        'Progression is controlled. Copied lessons start as drafts; staff review assignments and publish the new timetable.')

print(f'Wrote {len(list(OUT.glob("*.html")))} diagrams to {OUT}')
