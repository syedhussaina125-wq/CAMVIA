import assert from 'node:assert/strict'
import { defaultGradeBands, gradeFor, parseMarksCsv, summarizeResults, summarizeTerms } from './assessmentTools.ts'

assert.equal(gradeFor(85, defaultGradeBands), 'A')
assert.equal(gradeFor(0, defaultGradeBands), 'F')
assert.deepEqual(parseMarksCsv('Student ID,Score,Absent,Feedback\nSTU-1,88,No,Good\nSTU-2,,Yes,"Sick, excused"')[2], ['STU-2', '', 'Yes', 'Sick, excused'])
assert.throws(() => parseMarksCsv('Student ID,"unfinished'), /unfinished quoted field/)
const groups = summarizeResults([
  { id: '1', yearId: 'y', term: 'Term 1', subject: 'Math', title: 'Mid', date: '2026-01-01', studentScore: 40, studentAbsent: false, maximumScore: 50 },
  { id: '2', yearId: 'y', term: 'Term 1', subject: 'Math', title: 'Final', date: '2026-02-01', studentScore: null, studentAbsent: true, maximumScore: 50 },
], defaultGradeBands)
assert.equal(groups.length, 1)
assert.equal(groups[0].percentage, 40)
assert.equal(groups[0].grade, 'F')
assert.equal(summarizeTerms(groups, defaultGradeBands)[0].percentage, 40)
console.log('Assessment calculations and CSV parsing passed.')
