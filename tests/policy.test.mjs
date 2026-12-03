import test from 'node:test';
import assert from 'node:assert/strict';
import {complaintScope,canTransition,percent,csvCell} from '../lib/policy.mjs';
import {passwordHash,verifyPassword} from '../lib/auth.mjs';
test('resident scope requires both owner and barangay',()=>assert.deepEqual(complaintScope({role:'RESIDENT',id:'7',barangay_id:'2'}),{sql:'c.barangay_id = $1 AND c.resident_id = $2',params:['2','7']}));
test('barangay cannot escape scope; DILG has no raw complaint scope',()=>{assert.equal(complaintScope({role:'BARANGAY_ADMIN',barangay_id:'2'}).sql,'c.barangay_id = $1');assert.equal(complaintScope({role:'SUPER_ADMIN'}).sql,'FALSE')});
test('workflow restrictions',()=>{assert.equal(canTransition('SUBMITTED','RESOLVED'),false);assert.equal(canTransition('IN_PROGRESS','RESOLVED'),true);assert.equal(canTransition('RESOLVED','REOPENED'),true)});
test('empty denominator and CSV formula injection',()=>{assert.equal(percent(2,0),null);assert.equal(percent(1,4),25);assert.equal(csvCell('=1+1'),'"\'=1+1"')});
test('password hashing',()=>{const h=passwordHash('test-password-123');assert.equal(verifyPassword('test-password-123',h),true);assert.equal(verifyPassword('wrong',h),false)});
