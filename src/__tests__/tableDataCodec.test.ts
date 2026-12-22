import { describe, expect, it } from 'vitest';
import {
  parseCsvToTable,
  parseJsonToTable,
  serializeTableToJson
} from '../utils/tableDataCodec';

describe('tableDataCodec', () => {
  it('parses JSON object array, infers numeric columns, and round-trips nested arrays/objects', () => {
    const raw = JSON.stringify([
      {
        id: 'boss',
        hp: 1700,
        active: true,
        phase_skills: [{ hp: 0.8, skill: 'boss_slam' }],
        tags: ['demon', 'boss']
      },
      {
        id: 'grunt',
        hp: 140,
        active: false,
        phase_skills: [],
        tags: ['demon']
      }
    ]);

    const tbl = parseJsonToTable(raw, 'enemies');
    expect(tbl.columns).toEqual(['id', 'hp', 'active', 'phase_skills', 'tags']);
    expect(tbl.columnTypes).toEqual(['text', 'number', 'text', 'text', 'text']);
    expect(tbl.rows).toHaveLength(2);

    const exported = JSON.parse(serializeTableToJson(tbl.columns, tbl.rows, tbl.columnTypes));
    expect(exported[0].hp).toBe(1700);
    expect(exported[0].active).toBe(true);
    expect(exported[0].phase_skills).toEqual([{ hp: 0.8, skill: 'boss_slam' }]);
    expect(exported[0].tags).toEqual(['demon', 'boss']);
  });

  it('converts top-level JSON object to key-value table', () => {
    const tbl = parseJsonToTable('{"hero":"sprite.png","count":4}', 'visuals');
    expect(tbl.columns).toEqual(['键', '值']);
    expect(tbl.rows).toEqual([
      ['hero', 'sprite.png'],
      ['count', '4']
    ]);
  });

  it('parses RFC-4180 CSV with quoted commas and escaped quotes', () => {
    const csv = '\uFEFFid,name,desc\r\nPOT_01,"治疗, 小","恢复 ""40"" HP"\r\nREL_01,磨刀石,ATK +5\n';
    const tbl = parseCsvToTable(csv, 'items');
    expect(tbl.columns).toEqual(['id', 'name', 'desc']);
    expect(tbl.rows).toEqual([
      ['POT_01', '治疗, 小', '恢复 "40" HP'],
      ['REL_01', '磨刀石', 'ATK +5']
    ]);
  });
});
