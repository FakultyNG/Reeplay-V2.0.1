import {getCardDetailsSetting} from '@/api/platformSettings.api';
import {useCardDetailsVisibilityStore} from '@/store/cardDetailsVisibility.store';

export async function refreshCardDetailsVisibility() {
  const response = await getCardDetailsSetting();
  if (response.ok && response.data?.data) {
    useCardDetailsVisibilityStore.getState().setVisibility(response.data.data);
  }
  return response;
}
