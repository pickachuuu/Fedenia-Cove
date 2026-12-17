import test from 'node:test';
import assert from 'node:assert/strict';
import { permissionsForStaffRole } from '../_shared/staff-permissions.ts';
import { staffSnapshot } from '../_shared/demo/snapshot.ts';
import { createWorkspace } from '../_shared/demo/workspace.ts';
import { allowed } from './actions.ts';

test('role matrix for 17 operations and compound grants', () => {
  const adminOnly = ['category','policy','room','block','release'];
  const common = [
    {kind:'create',draft:{}}, {kind:'guest-edit'}, {kind:'note',target:{guestId:'guest'}},
    {kind:'note',target:{reference:'ref'}}, {kind:'confirmation'}, {kind:'edit'},
    {kind:'payment'}, {kind:'check-in'}, {kind:'check-out'}, {kind:'cancel'}, {kind:'no-show'}, {kind:'undo-check-in'},
  ];
  const actions=[...common,...adminOnly.map(kind=>({kind}))];
  for(const action of actions){
    assert.equal(allowed(action,'resort_admin',permissionsForStaffRole('resort_admin')),true,action.kind);
    assert.equal(allowed(action,'reservations_staff',permissionsForStaffRole('reservations_staff')),
      !adminOnly.includes(action.kind),action.kind);
    assert.equal(allowed(action,'custom',[]),false,action.kind);
  }
  const grants=['reservations.view','reservations.check_out'];
  assert.equal(allowed({kind:'check-out'},'custom',grants),true);
  assert.equal(allowed({kind:'check-out',payment:{amount:100}},'custom',grants),false);
  assert.equal(allowed({kind:'confirmation'},'custom',['reservations.view','communications.send']),false);
  assert.equal(allowed({kind:'create',draft:{guestId:'existing'}},'custom',['reservations.view','reservations.create']),false);
});

test('restricted snapshots omit guest notes, payments and history as appropriate',()=>{
  const state=createWorkspace('2027-01-01','Example',true).getState();
  assert.ok(state.guests.length && state.notes.length && state.communications.length);
  for(const permissions of [[],['calendar.view'],['accommodations.view'],['guests.view'],['reservations.view']]){
    const result=staffSnapshot(state,1,permissions);
    assert.deepEqual(result.notes,[]);
    assert.deepEqual(result.communications,[]);
    if(!permissions.includes('guests.view')) assert.deepEqual(result.guests,[]);
    if(!permissions.includes('reservations.view')){
      for(const booking of result.reservations){
        assert.equal(booking.guest.email,'');
        assert.equal(booking.guest.phone,'');
        assert.equal(booking.total,0);
        assert.deepEqual(booking.deposits,[]);
        assert.deepEqual(booking.activity,[]);
      }
    }
  }
});
