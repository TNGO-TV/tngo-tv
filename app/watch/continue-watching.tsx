'use client';
import {useEffect,useState} from 'react';
import type {PublicWatchFilm} from '../../lib/server/public-watch-film';
import {Rail,Section} from './watch-ui';
import {hasCustomerSession} from '../../lib/client/customer-session';
export function ContinueWatching(){
    const [films,setFilms]=useState<PublicWatchFilm[]>([]);
    useEffect(()=>{const controller=new AbortController();if(!hasCustomerSession())return()=>controller.abort();fetch('/api/v1/watch/progress',{cache:'no-store',signal:controller.signal}).then(async response=>{
        if(!response.ok)return;const data=await response.json() as {items:Array<{film:PublicWatchFilm}>};
        if(!controller.signal.aborted)setFilms(data.items.map(item=>item.film));
    }).catch(()=>{});return()=>controller.abort();},[]);
    return <Section heading="Continue watching"><Rail films={films} kind="film"/></Section>;
}
