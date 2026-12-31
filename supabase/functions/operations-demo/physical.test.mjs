import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorkspace } from '../_shared/demo/workspace.ts';
import { begins, ends, availableUnits, checkInProblem, freeUnits, migrateInventory, suggestMove } from '../_shared/demo/preview-data.ts';
import { demoRequest } from '../_shared/demo/commands.ts';
import { allowed, applyChange } from './actions.ts';
import { describeChange } from './activity.ts';

const day = n => '2090-05-0' + n;
const stay = (a,b) => ({ arrival:day(a), departure:day(b) });
const suite = { kind:'room', category:'room', name:'Pearl Garden Room', capacity:2, occupancy:2, nightlyPrice:500000 };
function fixture() {
  const store = createWorkspace(day(1), 'Manager', false);
  const save = change => applyChange(store, demoRequest.parse({ version:1, change }).change);
  assert.ifError(save(suite).error);
  const room = store.getState().rooms[0];
  const [a,b] = room.physical;
  const draft = (from,to,count=1) => ({ ...stay(from,to), guest:{name:'Demo',phone:'',email:''}, separateGuest:true,
    partySize:1, quantities:{[room.id]:count} });
  return { store, room, save, draft, a, b };
}

test('a room is required continuously, one approved move is atomic and respects locks', () => {
  const { store, room, save, draft, a, b } = fixture();
  assert.ifError(save({kind:'create',draft:draft(1,3)}).error);
  assert.ifError(save({kind:'create',draft:{...draft(4,6),choices:{[room.id]:[b.id]}}}).error);
  const before = store.getState();
  const request = draft(2,5);
  assert.equal(availableUnits(room, request, before.reservations),0);
  const move = suggestMove(room,begins(request),ends(request),before.reservations);
  assert.equal(move.target,b.id);
  const change = {kind:'create',draft:{...request,move}};
  assert.equal(allowed(change,'staff',['reservations.view','reservations.create']),false);
  assert.ok(save({...change,draft:{...change.draft,partySize:100}}).error);
  assert.deepEqual(store.getState(),before);
  assert.ifError(save(change).error);
  const after = store.getState();
  assert.equal(after.reservations[0].units[0].assignment.unitId,a.id);
  assert.equal(after.reservations[2].units[0].assignment.unitId,b.id);
  assert.equal(describeChange(change,before,after).length,2);
  assert.ok(save(change).error);
});

test('a missed departure cannot check in over a back-to-back booking, but an in-house guest can check out late', t => {
  t.mock.timers.enable({apis:['Date'],now:Date.parse(day(2)+'T11:59:00+08:00')});
  const {store,room,draft,a} = fixture();
  const desk = createWorkspace(day(2),'Manager',false);
  store.getState().createReservation({...draft(1,2),choices:{[room.id]:[a.id]}});
  store.getState().createReservation({...draft(2,3),choices:{[room.id]:[a.id]}});
  const reservations = store.getState().reservations;
  assert.equal(reservations.length,2);
  const missed = reservations[1].reference;
  desk.setState({rooms:[room],reservations});
  assert.ifError(desk.getState().recordPayment(missed,500000,'cash-1'));
  const before = desk.getState();
  assert.ifError(before.recordStayAction(missed,'check-in'));
  t.mock.timers.tick(60000);
  assert.ifError(desk.getState().recordStayAction(missed,'check-out'));
  desk.setState(before);
  assert.ok(desk.getState().recordStayAction(missed,'check-in'));
  t.mock.timers.tick(120*60000);
  assert.ok(desk.getState().recordStayAction(missed,'check-in'));
  assert.equal(desk.getState().reservations,before.reservations);
});

test('manual move preserves pricing, credits and messages and rejects occupied and checked-in units', () => {
  const {store,room,save,draft,a,b} = fixture();
  assert.ifError(save({kind:'create', draft:draft(1,3)}).error);
  const previous = store.getState();
  const [r] = previous.reservations;
  const change = {kind:'assign',move:{reference:r.reference,lineId:r.units[0].lineId,target:b.id,reason:'Guest preference'}};
  assert.equal(allowed(change,'staff',['reservations.view']),false);
  assert.ifError(save(change).error);
  const next = store.getState().reservations[0];
  assert.equal(next.units[0].assignment.locked,true);
  assert.equal(next.total,1000000);
  assert.equal(next.deposits,r.deposits);
  assert.equal(store.getState().communications,previous.communications);
  assert.equal(describeChange(change,previous,store.getState())[0].action,'Reassigned room');
  const occupied = {...r, reference:'other', units:next.units, checkedInAt:new Date().toISOString()};
  assert.match(checkInProblem(next,[room],[occupied]),/in-house/);
  store.setState({reservations:[{...next,checkedInAt:new Date().toISOString()}]});
  assert.ok(save({...change,move:{...change.move,target:a.id}}).error);
});

test('multi-unit lines are distinct, archival and duplicate choices cannot displace stays', () => {
  const {store,room,save,draft,a,b} = fixture();
  assert.ok(save({kind:'create',draft:{...draft(1,3,2),choices:{[room.id]:[a.id,a.id]}}}).error);
  assert.ifError(save({kind:'create',draft:draft(1,3,2)}).error);
  const [r] = store.getState().reservations;
  assert.equal(new Set(r.units.map(l=>l.assignment.unitId)).size,2);
  assert.equal(new Set(r.units.map(l=>l.lineId)).size,2);
  assert.ok(save({...suite,id:room.id,capacity:1,physical:[a,{...b,archived:true}]}).error);
  assert.ifError(save({kind:'cancel',reference:r.reference}).error);
  assert.equal(availableUnits(room,stay(1,3),store.getState().reservations),2);
});

test('hourly closures are half-open, release is idempotent and full days split by unit', () => {
  const {store,room,save,a,b} = fixture();
  const block = {...stay(1,1),startMinute:540,endMinute:720,units:1,unitIds:[a.id],kind:'maintenance',reason:'Deck'};
  const change = {kind:'block',id:room.id,block};
  assert.ifError(save(change).error);
  const now = () => store.getState().rooms[0];
  const start = Date.parse(day(1))/60000;
  assert.deepEqual(freeUnits(now(),start+540,start+720,[]),[b]);
  assert.equal(freeUnits(now(),start+720,start+780,[]).length,2);
  const release = {kind:'release',id:room.id,blockId:now().blocks[0].id};
  assert.ifError(save(release).error);
  assert.ok(save(release).error);
  assert.equal(freeUnits(now(),start+540,start+720,[]).length,2);
  assert.ifError(save({...change,block:{...block,...stay(1,2),startMinute:0,endMinute:0,units:2,unitIds:[a.id,b.id]}}).error);
  assert.equal(now().blocks.filter(b=>!b.releasedAt).length,2);
});

test('conversion is repeatable and fails closed for impossible assignments', () => {
  const {store,room,save,draft} = fixture();
  assert.ifError(save({kind:'create',draft:draft(1,3,2)}).error);
  const [r] = store.getState().reservations;
  const original = {...r, units:r.units.map(({assignment,lineId,...rest})=>rest)};
  const legacy = {...room,physical:undefined};
  const migrated = migrateInventory([legacy],[original]);
  assert.deepEqual(migrateInventory(migrated.rooms,migrated.reservations),migrated);
  assert.throws(()=>migrateInventory([{...legacy,capacity:1}],[original]),/Conflicting/);
  assert.equal(original.units[0].assignment,undefined);
});
