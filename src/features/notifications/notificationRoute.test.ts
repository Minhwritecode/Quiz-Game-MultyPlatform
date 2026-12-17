import {safeNotificationRoute} from './notificationRoute';
import {isNotificationReadForViewer,useNotificationStore} from './state/useNotificationStore';
import {fetchCloudNotificationsForCurrentUser} from '@/composition/platform';
jest.mock('@/composition/platform',()=>({fetchCloudNotificationsForCurrentUser:jest.fn(),markCloudNotificationsRead:jest.fn()}));

it('keeps the conversation ID and rejects external or privileged routes',()=>{
  expect(safeNotificationRoute('/messages?convId=a-b')).toBe('/messages?convId=a-b');
  for (const invalid of ['/admin','//external','/user/../admin','/messages?convId=','https://example.test']) {
    expect(safeNotificationRoute(invalid)).toBeNull();
  }
});

it('deduplicates notifications and scopes read and dismiss receipts',async()=>{
  useNotificationStore.setState({notifications:[]});
  const state=useNotificationStore.getState();
  const item={id:'n1',recipientId:'alice',kind:'follow' as const,title:'test',body:'test'};
  state.pushNotification({...item,id:'self',actorId:'alice'},false);
  state.pushNotification(item,false); state.pushNotification(item,false);
  const latest=()=>useNotificationStore.getState().notifications[0]!;
  expect(useNotificationStore.getState().notifications).toHaveLength(1);
  state.markRead('n1','bob'); state.markAllRead();
  expect(latest().readByUserIds).toEqual([]);
  state.markAllRead('alice'); state.dismissNotification('n1','alice');
  jest.mocked(fetchCloudNotificationsForCurrentUser).mockResolvedValueOnce([{
    ...item,userId:'alice',actionRoute:'/profile',read:false,createdAt:'2026-01-01'
  }]);
  await state.hydrateCloudNotifications('alice');
  expect(isNotificationReadForViewer(latest(),'alice')).toBe(true);
  expect(isNotificationReadForViewer(latest(),'bob')).toBe(false);
  expect(latest().dismissedByUserIds).toEqual(['alice']);
});
