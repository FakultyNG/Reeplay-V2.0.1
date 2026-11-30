import {Text} from 'react-native'
import React from 'react'
import { TouchableOpacity } from 'react-native'
import { NextIcon } from '@/assets/icons'

const EpisodeNext = ({onPress, expanded = false}: {onPress?: () => void; expanded?: boolean}) => {
  if (!onPress) {
    return null;
  }
  return (
    <TouchableOpacity
    onPress={onPress}
    style={{
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: 36,
        paddingHorizontal: 2,
    }}>
        <NextIcon />
        <Text className="ml-[5px] font-ROBOTO_700 text-white text-[10px]">
            {expanded ? 'Next episode' : 'Next'}
        </Text>
    </TouchableOpacity>
  )
}

export default EpisodeNext
