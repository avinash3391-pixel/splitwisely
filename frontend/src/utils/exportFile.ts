import {Platform} from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
export async function exportFile(name:string,content:string,mime:string){
  if(Platform.OS==='web'){
    const url=URL.createObjectURL(new Blob([content],{type:mime}));
    const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return;
  }
  if(!FileSystem.cacheDirectory||!await Sharing.isAvailableAsync())throw new Error('File sharing unavailable');
  const uri=FileSystem.cacheDirectory+name;
  await FileSystem.writeAsStringAsync(uri,content,{encoding:FileSystem.EncodingType.UTF8});
  try{await Sharing.shareAsync(uri,{mimeType:mime,dialogTitle:'Export Splitwisely data'});}
  finally{await FileSystem.deleteAsync(uri,{idempotent:true}).catch(()=>{});}
}
