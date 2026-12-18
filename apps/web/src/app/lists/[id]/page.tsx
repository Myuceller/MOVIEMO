import { SharedFilmList } from '@/components/scenelog/shared-film-list';
export const metadata = { title: '영화 리스트', robots: { index:false,follow:false } };
export default async function Page({params}:{params:Promise<{id:string}>}) { const {id}=await params;return <SharedFilmList id={id}/>; }
