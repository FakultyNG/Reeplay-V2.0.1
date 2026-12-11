import { View, Modal } from 'react-native'
import React, { useEffect, useState } from 'react'
import GetStartedScreen from '@/Screens/authentication/GetStartedScreen'
import AppPIN from '@/Screens/authentication/AppPIN'

export const LockComponent = ({startAtPin = false}: {startAtPin?: boolean}) => {
 const [screen, setScreen] = useState<'getStarted'|'pin'>(startAtPin ? 'pin' : 'getStarted')

 useEffect(() => {
    if (startAtPin) setScreen('pin');
 }, [startAtPin]);
 
 switch(screen){
    case 'getStarted':
        return <GetStartedScreen handleFunc={() => setScreen('pin')} screen={screen} />

    case 'pin':
        return <AppPIN handleFunc={() => setScreen('getStarted')} />
 }
}

const ModalComponent = ({startAtPin = false}: {startAtPin?: boolean}) =>{
    return(
        <Modal visible style={{backgroundColor:'#000'}}>
            <View className='flex-1 bg-black'>
            <LockComponent startAtPin={startAtPin} />
            </View>
        </Modal>
    )
}

export default ModalComponent
