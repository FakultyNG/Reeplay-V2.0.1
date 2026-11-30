import {ScrollView} from 'react-native';
import {ReactNode} from 'react';
import {AppView} from '@/components';
import Size from '@/Utils/useResponsiveSize';

type Props = {
  isComment: boolean;
  commentPanel: ReactNode;
  showingRating: boolean;
  ratingPanel: ReactNode;
  detailsBody: ReactNode;
};

/** Platform-specific scroll chrome around comments / rating / details. */
const PreviewPortraitScroll = ({
  isComment,
  commentPanel,
  showingRating,
  ratingPanel,
  detailsBody,
}: Props) => {
  return (
    <AppView
      style={isComment ? {height: Size.hp(55)} : {flex: 1, minHeight: 1}}
      className="relative mt-1">
      {commentPanel}
      <ScrollView
        style={{flex: 1}}
        contentContainerStyle={{
          flexGrow: 1,
          paddingBottom: Size.calcHeight(72),
          paddingTop: 2,
        }}
        showsVerticalScrollIndicator={false}>
        {showingRating ? ratingPanel : detailsBody}
      </ScrollView>
    </AppView>
  );
};

export default PreviewPortraitScroll;
