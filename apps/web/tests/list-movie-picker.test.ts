import assert from 'node:assert/strict';
import test from 'node:test';
import { sortWatchedMovies } from '../src/lib/list-movie-picker';
import { normalizeMovie } from '../src/lib/archive-movies';
import { movies } from '../src/data/movies';
const films=['다 영화','가 영화','나 영화','라 영화'].map((title,i)=>({...normalizeMovie(movies[0]),id:String(i),title,originalTitle:`Movie ${i}`,rating:5-i}));
const logs=[
 {movieId:'0',rating:0,watchedOn:'2026-12-01',createdAt:'2026-12-03'},
 {movieId:'1',rating:null,watchedOn:'',createdAt:'2026-12-04'},
 {movieId:'2',rating:4,watchedOn:'2026-12-02',createdAt:'2026-12-02'},
 {movieId:'3',rating:2,watchedOn:'2026-11-30',createdAt:'2026-12-01'},
];
test('watched picker uses personal ratings, preserves zero and sorts unrated last in both directions',()=>{
 assert.deepEqual(sortWatchedMovies(films,logs,'','rating-desc').map(m=>m.id),['2','3','0','1']);
 assert.deepEqual(sortWatchedMovies(films,logs,'','rating-asc').map(m=>m.id),['0','3','2','1']);
 assert.equal(films[0].id,'0');
});
test('watched date sorts put unknown dates last and distinguish record date',()=>{
 assert.deepEqual(sortWatchedMovies(films,logs,'','watched-desc').map(m=>m.id),['2','0','3','1']);
 assert.deepEqual(sortWatchedMovies(films,logs,'','watched-asc').map(m=>m.id),['3','0','2','1']);
 assert.deepEqual(sortWatchedMovies(films,logs,'','recorded').map(m=>m.id),['1','0','2','3']);
});
test('title ordering and normalized title search exclude films without viewing records',()=>{
 assert.deepEqual(sortWatchedMovies(films,logs,'','title').map(m=>m.title),['가 영화','나 영화','다 영화','라 영화']);
 assert.deepEqual(sortWatchedMovies(films,logs,'나영화','title').map(m=>m.id),['2']);
 assert.deepEqual(sortWatchedMovies(films,logs,'MOVIE 2','title').map(m=>m.id),['2']);
 assert.equal(sortWatchedMovies(films,[],'','title').length,0);
});
