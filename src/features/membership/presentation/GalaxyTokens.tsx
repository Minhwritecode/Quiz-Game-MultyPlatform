import { useEffect, useState } from 'react';
import { AppState, Text, View } from 'react-native';
import { galaxyCheckout, galaxyTest, isGalaxy } from '@/composition/platform';
import { useAuthStore } from '@/core/state/useAuthStore';
import { useAiQuizStore } from '@/features/ai-quiz/state/useAiQuizStore';
import { Button, usePalette } from '@/shared/ui';
import { spacing, typography } from '@/core/theme/tokens';

function updateBalance(id: string, balance?: number | null) {
  if (balance != null && useAuthStore.getState().user?.id === id) {
    useAiQuizStore.setState({tokenBalance:balance});
  }
}

export function useGalaxyRecovery() {
  const id = useAuthStore(s => s.user?.id);
  useEffect(() => {
    if (!isGalaxy || !id) return;
    const recover = () => {
      void galaxyCheckout(id).then(result => updateBalance(id, result?.balance)).catch(() => {
        // The purchase remains in Galaxy Store for retry in the account panel.
      });
    };
    recover();
    const sub = AppState.addEventListener('change', status => {
      if (status === 'active') recover();
    });
    return () => sub.remove();
  }, [id]);
}

export function GalaxyTokens() {
  const id = useAuthStore(s => s.user?.id);
  return <Offer key={id ?? 'guest'} id={id} />;
}

function Offer({id}: {id?:string}) {
  const palette = usePalette();
  const [price,setPrice] = useState('');
  const [status,setStatus] = useState(id ? 'Đang kiểm tra giao dịch…' : 'Đăng nhập Papyrus để xem giao dịch Galaxy Store.');
  const [busy,setBusy] = useState(Boolean(id));
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!id) return;
    let current = true;
    void galaxyCheckout(id).then(offer => {
      if (!current) return;
      updateBalance(id, offer?.balance);
      setPrice(offer?.price ?? '');
      setStatus(!offer ? 'Chưa mở bán trên Galaxy Store.' : offer.restored
        ? 'Đã xử lý giao dịch còn chờ.' : '');
    }).catch(err => {
      if (current) setStatus(err.message === 'other_account'
        ? 'Hãy đăng nhập đúng tài khoản Papyrus đã mua gói còn chờ.'
        : 'Chưa thể xác minh với Galaxy Store. Nếu đã thanh toán, hãy thử đồng bộ lại.');
    }).finally(() => { if (current) setBusy(false); });
    return () => { current = false; };
  },[id,attempt]);

  async function purchase() {
    if (!id || busy || !price) return;
    setBusy(true);
    try {
      const result = await galaxyCheckout(id,true);
      if (!result || useAuthStore.getState().user?.id !== id) throw Error();
      updateBalance(id,result.balance);
      setStatus(galaxyTest ? 'Đã kiểm tra biên lai thử nghiệm. Số dư thật giữ nguyên.'
        : result.restored ? 'Đã khôi phục giao dịch đang chờ. Không phát sinh đơn mới.'
        : 'Galaxy Store đã xác nhận giao dịch. Số dư hiện tại là ' + result.balance + ' Token.');
    } catch {
      setPrice('');
      setStatus('Giao dịch đã hủy hoặc đang chờ xác minh. Nếu đã trừ tiền, hãy đồng bộ lại trước khi mua tiếp.');
    } finally { setBusy(false); }
  }

  return (
    <View style={{gap:spacing.sm,marginVertical:spacing.sm}}>
      <Text style={[typography.title,{color:palette.ink,flexShrink:1}]}>100 AI Token</Text>
      <Text style={[typography.body,{color:palette.inkMuted,flexShrink:1}]}>
        Mua một lần cho tài khoản hiện tại, không tự gia hạn. Dùng cho các lượt tạo đề tính Token. Hạn mức tạo đề trực tuyến theo ngày vẫn áp dụng.
      </Text>
      {galaxyTest && <Text style={{color:palette.ink,flexShrink:1}}>Bản thử nghiệm · Không cấp Token thật</Text>}
      {!!status && <Text accessibilityLiveRegion="polite" style={{color:palette.ink,flexShrink:1}}>{status}</Text>}
      {!!price && !!id && <Button disabled={busy} onPress={() => void purchase()} fullWidth>
        {(galaxyTest ? 'Mua thử · ' : 'Mua qua Samsung · ') + price}
      </Button>}
      {!!id && <Button disabled={busy} variant="secondary" onPress={() => {
          setBusy(true);
          setPrice('');
          setStatus('Đang kiểm tra giao dịch…');
          setAttempt(n => n+1);
        }} fullWidth>
        Đồng bộ giao dịch
      </Button>}
    </View>
  );
}
