/*!
 * Stockfish.js 19 (c) 2026, Chess.com, LLC
 * https://github.com/nmrugg/stockfish.js
 * License: GPLv3
 *
 * Based on Stockfish (c) T. Romstad, M. Costalba, J. Kiiski, G. Linscott and other contributors.
 * https://github.com/official-stockfish/Stockfish
 *
 * Nets by Chris Bao (sscg13)
 * https://tests.stockfishchess.org/nns?network_name=nn-61e7af4bb97d
 */
!function(){function e(){var e,t=(e=globalThis.document?.currentScript?.src,async function(t={}){var r=t,n=!!globalThis.window,a=!!globalThis.WorkerGlobalScope,o=globalThis.process?.versions?.node&&"renderer"!=globalThis.process?.type;"undefined"!=typeof global&&"[object process]"===Object.prototype.toString.call(global.process)&&"undefined"!=typeof fetch&&("undefined"==typeof XMLHttpRequest&&(global.XMLHttpRequest=function(){var e,t={readyState:0,status:0,onerror:null,onreadystatechange:null,onload:null,open:function(t,r){e=r},send:function(){require("fs").readFile(e,function(e,r){t.readyState=4,e?(t.status=404,t.onerror(e)):(t.status=200,t.response=r,t.onreadystatechange(),t.onload())})}};return t}),fetch=null),r.print=function(e){r.listener&&r.listener(e)},r.printErr=function(e){r.listener&&r.listener(e)},r.terminate=function(){"undefined"!=typeof PThread&&PThread.Ha()};var i=[],s="./this.program",f=(e,t)=>{throw t};"undefined"!=typeof __filename?e=__filename:a&&(e=self.location.href);var u,l,c="";if(o){var d=require("node:fs");c=__dirname+"/",l=e=>(e=y(e)?new URL(e):e,d.readFileSync(e)),u=async e=>(e=y(e)?new URL(e):e,d.readFileSync(e,void 0)),process.argv.length>1&&(s=process.argv[1].replace(/\\/g,"/")),i=process.argv.slice(2),f=(e,t)=>{throw process.exitCode=e,t}}else if(n||a){try{c=new URL(".",e).href}catch{}a&&(l=e=>{var t=new XMLHttpRequest;return t.open("GET",e,!1),t.responseType="arraybuffer",t.send(null),new Uint8Array(t.response)}),u=async e=>{if((e=await fetch(e,{credentials:"same-origin"})).ok)return e.arrayBuffer();throw Error(e.status+" : "+e.url)}}var h,m,w=function(){}.bind(),p=function(){}.bind(),v=!1,y=e=>e.startsWith("file://");function g(){if(!S?.buffer?.resizable){var e=Ke.buffer;S=new Int8Array(e),ge=new Int16Array(e),pe=new Uint8Array(e),F=new Int32Array(e),ve=new Uint32Array(e),be=new Float64Array(e),ye=new BigInt64Array(e)}}function b(e){throw p(e=`Aborted(${e})`),v=!0,new WebAssembly.RuntimeError(e+". Build with -sASSERTIONS for more info.")}class k{name="ExitStatus";constructor(e){this.message=`Program terminated with exit(${e})`,this.status=e}}var S,F,T=()=>{var e=F[+Se>>2];return Se+=4,e},M=(e,t)=>{for(var r=0,n=e.length-1;n>=0;n--){var a=e[n];"."===a?e.splice(n,1):".."===a?(e.splice(n,1),r++):r&&(e.splice(n,1),r--)}if(t)for(;r;r--)e.unshift("..");return e},x=e=>{var t="/"===e.charAt(0),r="/"===e.slice(-1);return(e=M(e.split("/").filter(e=>!!e),!t).join("/"))||t||(e="."),e&&r&&(e+="/"),(t?"/":"")+e},I=e=>{var t=/^(\/?|)([\s\S]*?)((?:\.{1,2}|[^\/]+?|)(\.[^.\/]*|))(?:[\/]*)$/.exec(e).slice(1);return e=t[0],t=t[1],e||t?(t&&=t.slice(0,-1),e+t):"."},A=e=>(A=(()=>{if(o){var e=require("node:crypto");return t=>(e.randomFillSync(t),0)}return e=>(crypto.getRandomValues(e),0)})())(e),E=globalThis.TextDecoder&&new TextDecoder,G=(e,t=0)=>{for(var r=t,n=r+NaN;e[r]&&!(r>=n);)++r;if(r-t>16&&e.buffer&&E)return E.decode(e.subarray(t,r));for(n="";t<r;){var a=e[t++];if(128&a){var o=63&e[t++];if(192==(224&a))n+=String.fromCharCode((31&a)<<6|o);else{var i=63&e[t++];(a=224==(240&a)?(15&a)<<12|o<<6|i:(7&a)<<18|o<<12|i<<6|63&e[t++])<65536?n+=String.fromCharCode(a):(a-=65536,n+=String.fromCharCode(55296|a>>10,56320|1023&a))}}else n+=String.fromCharCode(a)}return n},_=[],C=e=>{for(var t=0,r=0;r<e.length;++r){var n=e.charCodeAt(r);n<=127?t++:n<=2047?t+=2:n>=55296&&n<=57343?(t+=4,++r):t+=3}return t},L=(e,t,r,n)=>{if(!(n>0))return 0;var a=r;n=r+n-1;for(var o=0;o<e.length;++o){var i=e.codePointAt(o);if(i<=127){if(r>=n)break;t[r++]=i}else if(i<=2047){if(r+1>=n)break;t[r++]=192|i>>6,t[r++]=128|63&i}else if(i<=65535){if(r+2>=n)break;t[r++]=224|i>>12,t[r++]=128|i>>6&63,t[r++]=128|63&i}else{if(r+3>=n)break;t[r++]=240|i>>18,t[r++]=128|i>>12&63,t[r++]=128|i>>6&63,t[r++]=128|63&i,o++}}return t[r]=0,r-a},D=[];function U(e,t){D[e]={input:[],output:[],R:t},ie(e,P)}var P={open(e){var t=D[e.node.rdev];if(!t)throw new H(43);e.tty=t,e.seekable=!1},close(e){e.tty.R.fsync(e.tty)},fsync(e){e.tty.R.fsync(e.tty)},read(e,t,r,n){if(!e.tty||!e.tty.R.ha)throw new H(60);for(var a=0,o=0;o<n;o++){try{var i=e.tty.R.ha(e.tty)}catch(e){throw new H(29)}if(void 0===i&&!a)throw new H(6);if(null==i)break;if(a++,t[r+o]=i,10===i)break}return a&&(e.node.atime=Date.now()),a},write(e,t,r,n){if(!e.tty||!e.tty.R.ea)throw new H(60);try{for(var a=0;a<n;a++)e.tty.R.ea(e.tty,t[r+a])}catch(e){throw new H(29)}return n&&(e.node.mtime=e.node.ctime=Date.now()),a}},j={ha(){e:{if(!_.length){var e=null;if(o){var t=Buffer.alloc(256),r=0,n=process.stdin.fd;try{r=d.readSync(n,t,0,256)}catch(e){if(!e.toString().includes("EOF"))throw e;r=0}r>0&&(e=t.slice(0,r).toString("utf-8"))}else globalThis.window?.prompt&&null!==(e=window.prompt("Input: "))&&(e+="\n");if(!e){e=null;break e}t=Array(C(e)+1),e=L(e,t,0,t.length),t.length=e,_=t}e=_.shift()}return e},ea(e,t){null===t||10===t?(w(G(e.output)),e.output=[]):0!=t&&e.output.push(t)},fsync(e){e.output?.length>0&&(w(G(e.output)),e.output=[])},qa:()=>({Aa:25856,Ca:5,za:191,Ba:35387,ya:[3,28,127,21,4,0,1,0,17,19,26,0,18,15,23,22,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0]}),ra:()=>0,sa:()=>[24,80]},R={ea(e,t){null===t||10===t?(p(G(e.output)),e.output=[]):0!=t&&e.output.push(t)},fsync(e){e.output?.length>0&&(p(G(e.output)),e.output=[])}},N={N:null,P:()=>N.createNode(null,"/",16895,0),createNode(e,t,r,n){if(24576==(61440&r)||4096==(61440&r))throw new H(63);return N.N||(N.N={dir:{node:{T:N.G.T,S:N.G.S,lookup:N.G.lookup,V:N.G.V,rename:N.G.rename,unlink:N.G.unlink,rmdir:N.G.rmdir,readdir:N.G.readdir,symlink:N.G.symlink},stream:{M:N.F.M}},file:{node:{T:N.G.T,S:N.G.S},stream:{M:N.F.M,read:N.F.read,write:N.F.write,ja:N.F.ja,la:N.F.la}},link:{node:{T:N.G.T,S:N.G.S,readlink:N.G.readlink},stream:{}},ga:{node:{T:N.G.T,S:N.G.S},stream:oe}}),16384==(61440&(r=Q(e,t,r,n)).mode)?(r.G=N.N.dir.node,r.F=N.N.dir.stream,r.I={}):32768==(61440&r.mode)?(r.G=N.N.file.node,r.F=N.N.file.stream,r.J=0,r.I=N.na??(N.na=new Uint8Array(0))):40960==(61440&r.mode)?(r.G=N.N.link.node,r.F=N.N.link.stream):8192==(61440&r.mode)&&(r.G=N.N.ga.node,r.F=N.N.ga.stream),r.atime=r.mtime=r.ctime=Date.now(),e&&(e.I[t]=r,e.atime=e.mtime=e.ctime=r.atime),r},G:{T(e){var t={};return t.dev=8192==(61440&e.mode)?e.id:1,t.ino=e.id,t.mode=e.mode,t.nlink=1,t.uid=0,t.gid=0,t.rdev=e.rdev,16384==(61440&e.mode)?t.size=4096:32768==(61440&e.mode)?t.size=e.J:40960==(61440&e.mode)?t.size=e.link.length:t.size=0,t.atime=new Date(e.atime),t.mtime=new Date(e.mtime),t.ctime=new Date(e.ctime),t.blksize=4096,t.blocks=Math.ceil(t.size/t.blksize),t},S(e,t){for(var r of["mode","atime","mtime","ctime"])null!=t[r]&&(e[r]=t[r]);void 0!==t.size&&(t=t.size,e.J!=t&&(r=e.I,e.I=new Uint8Array(t),e.I.set(r.subarray(0,Math.min(t,e.J))),e.J=t))},lookup(){throw N.X||(N.X=new H(44),N.X.stack="<generic error, no stack>"),N.X},V:(e,t,r,n)=>N.createNode(e,t,r,n),rename(e,t,r){try{var n=K(t,r)}catch(e){}if(n){if(16384==(61440&e.mode))for(var a in n.I)throw new H(55);if(a=Z(n.parent.id,n.name),z[a]===n)z[a]=n.U;else for(a=z[a];a;){if(a.U===n){a.U=n.U;break}a=a.U}}delete e.parent.I[e.name],t.I[r]=e,e.name=r,t.ctime=t.mtime=e.parent.ctime=e.parent.mtime=Date.now()},unlink(e,t){delete e.I[t],e.ctime=e.mtime=Date.now()},rmdir(e,t){var r,n=K(e,t);for(r in n.I)throw new H(55);delete e.I[t],e.ctime=e.mtime=Date.now()},readdir:e=>[".","..",...Object.keys(e.I)],symlink:(e,t,r)=>((e=N.createNode(e,t,41471,0)).link=r,e),readlink(e){if(40960!=(61440&e.mode))throw new H(28);return e.link}},F:{read:(e,t,r,n,a)=>a>=e.node.J?0:(n=Math.min(e.node.J-a,n),t.set(e.node.I.subarray(a,a+n),r),n),write(e,t,r,n,a,o){if(t.buffer===S.buffer&&(o=!1),!n)return 0;if((e=e.node).mtime=e.ctime=Date.now(),o)e.I=t.subarray(r,r+n),e.J=n;else if(e.J||a){o=a+n;var i=e.I.length;i>=o||(o=Math.max(o,i*(i<1048576?2:1.125)>>>0),i&&(o=Math.max(o,256)),i=e.I.subarray(0,e.J),e.I=new Uint8Array(o),e.I.set(i)),e.I.set(t.subarray(r,r+n),a),e.J=Math.max(e.J,a+n)}else e.I=t.slice(r,r+n),e.J=n;return n},M(e,t,r){if(1===r?t+=e.position:2===r&&32768==(61440&e.node.mode)&&(t+=e.node.J),t<0)throw new H(28);return t},ja(e,t,r,n,a){if(32768!=(61440&e.node.mode))throw new H(43);if(e=e.node.I,2&a||e.buffer!==S.buffer){if(n=!0,b(),!(a=void 0))throw new H(48);e&&((r>0||r+t<e.length)&&(e=e.subarray?e.subarray(r,r+t):Array.prototype.slice.call(e,r,r+t)),S.set(e,a))}else n=!1,a=e.byteOffset;return{Ga:a,xa:n}},la:(e,t,r,n)=>(N.F.write(e,t,0,n,r,!1),0)}},O=null,$={},W=[],q=1,z=null,B=!1,J=!0,H=class{name="ErrnoError";constructor(e){this.L=e}},V=class{shared={};node=null;get flags(){return this.shared.flags}set flags(e){this.shared.flags=e}get position(){return this.shared.position}set position(e){this.shared.position=e}},X=class{G={};F={};W=null;listeners=null;fa=0;constructor(e,t,r,n){e||=this,this.parent=e,this.P=e.P,this.id=q++,this.name=t,this.mode=r,this.rdev=n,this.atime=this.mtime=this.ctime=Date.now()}get read(){return!(365&~this.mode)}set read(e){e?this.mode|=365:this.mode&=-366}get write(){return!(146&~this.mode)}set write(e){e?this.mode|=146:this.mode&=-147}va(){if(this.listeners){var e;for(t of this.listeners)t.exclusive?(e||=[]).push(t):t.ma(32);if(e){var t=(this.fa||0)%e.length;this.fa=t+1,e[t].ma(32)}}}};function Y(e,t={}){if(!e)throw new H(44);t.Z??(t.Z=!0),"/"===e.charAt(0)||(e="//"+e);var r=0;e:for(;r<40;r++){e=e.split("/").filter(e=>!!e);for(var n=O,a="/",o=0;o<e.length;o++){var i=o===e.length-1;if(i&&t.parent)break;if("."!==e[o])if(".."===e[o]){if(a=I(a),n===n.parent){e=a+"/"+e.slice(o+1).join("/"),r--;continue e}n=n.parent}else{a=x(a+"/"+e[o]);try{n=K(n,e[o])}catch(e){if(44===e?.L&&i&&t.ua)return{path:a};throw e}if(!n.W||i&&!t.Z||(n=n.W.root),40960==(61440&n.mode)&&(!i||t.Y)){if(!n.G.readlink)throw new H(52);"/"===(n=n.G.readlink(n)).charAt(0)||(n=I(a)+"/"+n),e=n+"/"+e.slice(o+1).join("/");continue e}}}return{path:a,node:n}}throw new H(32)}function Z(e,t){for(var r=0,n=0;n<t.length;n++)r=(r<<5)-r+t.charCodeAt(n)|0;return(e+r>>>0)%z.length}function K(e,t){var r=16384==(61440&e.mode)?(r=ee(e,"x"))?r:e.G.lookup?0:2:54;if(r)throw new H(r);for(r=z[Z(e.id,t)];r;r=r.U){var n=r.name;if(r.parent.id===e.id&&n===t)return r}return e.G.lookup(e,t)}function Q(e,t,r,n){return t=Z((e=new X(e,t,r,n)).parent.id,e.name),e.U=z[t],z[t]=e}function ee(e,t){return J?0:t.includes("r")&&!(292&e.mode)||t.includes("w")&&!(146&e.mode)||t.includes("x")&&!(73&e.mode)?2:0}function te(e,t){if(16384!=(61440&e.mode))return 54;try{return K(e,t),20}catch(e){}return ee(e,"wx")}function re(e){if(!(e=W[e]))throw new H(8);return e}function ne(e,t=-1){if(e=Object.assign(new V,e),-1==t)e:{for(t=0;t<=4096;t++)if(!W[t])break e;throw new H(33)}return e.fd=t,W[t]=e}function ae(e,t){var r=void 0,n=r?null:e;if(r??=e.G.S,!r)throw new H(63);try{r(n,t)}catch(e){if(e instanceof RangeError)throw new H(22);throw e}}var oe={open(e){e.F=$[e.node.rdev].F,e.F.open?.(e)},M(){throw new H(70)}};function ie(e,t){$[e]={F:t}}function se(e,t){var r="/"===t;if(r&&O)throw new H(10);if(!r&&t){var n=Y(t,{Z:!1});if(t=n.path,(n=n.node).W)throw new H(10);if(16384!=(61440&n.mode))throw new H(54)}t={type:e,Fa:{},ka:t,ta:[]},(e=e.P(t)).P=t,t.root=e,r?O=e:n&&(n.W=t,n.P&&n.P.ta.push(t))}function fe(e,t,r){var n=Y(e,{parent:!0}).node;if(!(e=e&&e.match(/([^\/]+|\/)\/*$/)[1]))throw new H(28);if("."===e||".."===e)throw new H(20);var a=te(n,e);if(a)throw new H(a);if(!n.G.V)throw new H(63);return n.G.V(n,e,t,r)}function ue(e){return fe(e,16895,0)}function le(e,t,r){void 0===r&&(r=t,t=438),fe(e,8192|t,r)}function ce(e,t){if(!((...e)=>{for(var t="",r=!1,n=e.length-1;n>=-1&&!r;n--){if("string"!=typeof(r=n>=0?e[n]:"/"))throw new TypeError("Arguments to path.resolve must be strings");if(!r)return"";t=r+"/"+t,r="/"===r.charAt(0)}return(r?"/":"")+(t=M(t.split("/").filter(e=>!!e),!r).join("/"))||"."})(e))throw new H(44);var r=Y(t,{parent:!0}).node;if(!r)throw new H(44);var n=te(r,t=t&&t.match(/([^\/]+|\/)\/*$/)[1]);if(n)throw new H(n);if(!r.G.symlink)throw new H(63);r.G.symlink(r,t,e)}function de(e,t,r=438){if(""===e)throw new H(44);if("string"==typeof t){var n={r:0,"r+":2,w:577,"w+":578,a:1089,"a+":1090}[t];if(void 0===n)throw Error(`Unknown file open mode: ${t}`);t=n}if(r=64&t?4095&r|32768:0,"object"==typeof e)n=e;else{var a=e.endsWith("/"),o=Y(e,{Y:!(131072&t),ua:!0});n=o.node,e=o.path}if(o=!1,64&t)if(n){if(128&t)throw new H(20)}else{if(a)throw new H(31);n=fe(e,511|r,0),o=!0}if(!n)throw new H(44);if(8192==(61440&n.mode)&&(t&=-513),65536&t&&16384!=(61440&n.mode))throw new H(54);if(!o&&(n?40960==(61440&n.mode)?a=32:(a=["r","w","rw"][3&t],512&t&&(a+="w"),a=16384==(61440&n.mode)&&("r"!==a||576&t)?31:ee(n,a)):a=44,a))throw new H(a);if(512&t&&!o){if(16384==(61440&(a="string"==typeof(a=n)?Y(a,{Y:!0}).node:a).mode))throw new H(31);if(32768!=(61440&a.mode))throw new H(28);if(e=ee(a,"w"))throw new H(e);ae(a,{size:0,timestamp:Date.now()})}e:{for(a=n;;){if(a===a.parent){a=a.P.ka;var i=i?"/"!==a[a.length-1]?`${a}/${i}`:a+i:a;break e}i=i?`${a.name}/${i}`:a.name,a=a.parent}i=void 0}return(t=ne({node:n,path:i,flags:-131713&t,seekable:!0,position:0,F:n.F,wa:[],error:!1})).F.open&&t.F.open(t),o&&(r&=511,ae(n="string"==typeof n?Y(n,{Y:!0}).node:n,{mode:4095&r|-4096&n.mode,ctime:Date.now(),Da:void 0})),t}function he(e,t,r){if(null===e.fd)throw new H(8);if(!e.seekable||!e.F.M)throw new H(70);if(0!=r&&1!=r&&2!=r)throw new H(28);e.position=e.F.M(e,t,r),e.wa=[]}function me(e,t,r,n){var a=void 0;if(n<0||a<0)throw new H(28);if(null===e.fd)throw new H(8);if(!(2097155&e.flags))throw new H(8);if(16384==(61440&e.node.mode))throw new H(31);if(!e.F.write)throw new H(28);e.seekable&&1024&e.flags&&he(e,0,2);var o=void 0!==a;if(o){if(!e.seekable)throw new H(70)}else a=e.position;return t=e.F.write(e,t,r,n,a,void 0),o||(e.position+=t),t}function we(e,t){e=x("/dev/"+e);var r=(e=>{var t=0;return e&&(t|=365),t})(!!t);we.ia??(we.ia=64);var n=we.ia++<<8;ie(n,{open(e){e.seekable=!1},close(){},read(e,r,n,a){for(var o=0,i=0;i<a;i++){try{var s=t()}catch(e){throw new H(29)}if(void 0===s&&!o)throw new H(6);if(null==s)break;o++,r[n+i]=s}return o&&(e.node.atime=Date.now()),o},write(e,t,r,n){for(var a=0;a<n;a++)try{(void 0)(t[r+a])}catch(e){throw new H(29)}return n&&(e.node.mtime=e.node.ctime=Date.now()),a}}),le(e,r,n)}var pe,ve,ye,ge,be,ke,Se=void 0,Fe={},Te=e=>{if(!v)try{return e()}catch(e){e instanceof k||"unwind"==e||f(1,e)}},Me=[],xe={},Ie=()=>{if(!ke){var e,t={USER:"web_user",LOGNAME:"web_user",PATH:"/",PWD:"/",HOME:"/home/web_user",LANG:(globalThis.navigator?.language??"C").replace("-","_")+".UTF-8",_:s};for(e in xe)void 0===xe[e]?delete t[e]:t[e]=xe[e];var r=[];for(e in t)r.push(`${e}=${t[e]}`);ke=r}return ke},Ae=e=>{var t=C(e)+1,r=Je(t);return L(e,pe,r,t),r},Ee=e=>{try{e()}catch(e){b(e)}};function Ge(e){var t=(...t)=>{De.push(e);try{return e(...t)}finally{v||(De.pop(),Ce&&1===_e&&!De.length&&(_e=0,Ee(Xe),"undefined"!=typeof Fibers&&Fibers.Ja()))}};return je.set(e,t),t}var _e=0,Ce=null,Le=0,De=[],Ue=new Map,Pe=new Map,je=new Map,Re=0,Ne=null,Oe=[];z=Array(4096),se(N,"/"),ue("/tmp"),ue("/home"),ue("/home/web_user"),function(){ue("/dev"),ie(259,{read:()=>0,write:(e,t,r,n)=>n,M:()=>0}),le("/dev/null",259),U(1280,j),U(1536,R),le("/dev/tty",1280),le("/dev/tty1",1536);var e=new Uint8Array(1024),t=0,r=()=>(t||(A(e),t=e.byteLength),e[--t]);we("random",r),we("urandom",r),ue("/dev/shm"),ue("/dev/shm/tmp")}(),function(){ue("/proc");var e=ue("/proc/self");ue("/proc/self/fd"),se({P(){var t=Q(e,"fd",16895,73);return t.F={M:N.F.M},t.G={lookup(e,t){var r=re(e=+t);return(e={parent:null,P:{ka:"fake"},G:{readlink:()=>r.path},id:e+1}).parent=e},readdir:()=>Array.from(W.entries()).filter(([,e])=>e).map(([e])=>e.toString())},t}},"/proc/self/fd")}(),r.print&&(w=r.print),r.printErr&&(p=r.printErr),r.wasmBinary&&(h=r.wasmBinary),r.ccall=(e,t,n,a,o)=>{function i(e){return u&&Be(u),"string"===t?e?G(pe,e):"":"boolean"===t?!!e:e}var s={string:e=>{var t=0;return null!=e&&0!==e&&(t=Ae(e)),t},array:e=>{var t=Je(e.length);return S.set(e,t),t}};e=r["_"+e];var f=[],u=0;if(a)for(var l=0;l<a.length;l++){var c=s[n[l]];c?(u||=He(),f[l]=c(a[l])):f[l]=a[l]}return n=Ce,a=e(...f),o=o?.async,Ce!=n?new Promise((e,t)=>{Ne={resolve:e,reject:t}}).then(i):(a=i(a),o?Promise.resolve(a):a)};var $e,We,qe,ze,Be,Je,He,Ve,Xe,Ye,Ze,Ke,Qe,et={1222568:()=>{try{r.onDoneSearching()}catch(e){}}},tt={b:function(e,t,r){Se=r;try{var n=re(e);switch(t){case 0:var a=T();if(a<0)break;for(;W[a];)a++;return function(e,t=-1){return e=ne(e,t),e.F?.Ea?.(e),e}(n,a).fd;case 1:case 2:case 13:case 14:return 0;case 3:return n.flags;case 4:return a=T(),n.flags=-289793&n.flags|289792&a,0;case 12:return a=T(),ge[a+0>>1]=2,0}return-28}catch(e){if("ErrnoError"!==e.name)throw e;return-e.L}},r:function(e,t,r){Se=r;try{var n=re(e);switch(t){case 21509:case 21510:case 21511:case 21512:case 21524:case 21515:return n.tty?0:-59;case 21505:if(!n.tty)return-59;if(n.tty.R.qa){e=[3,28,127,21,4,0,1,0,17,19,26,0,18,15,23,22,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0];var a=T();F[a>>2]=25856,F[a+4>>2]=5,F[a+8>>2]=191,F[a+12>>2]=35387;for(var o=0;o<32;o++)S[a+o+17]=e[o]||0}return 0;case 21506:case 21507:case 21508:if(!n.tty)return-59;if(n.tty.R.ra)for(a=T(),e=[],o=0;o<32;o++)e.push(S[a+o+17]);return 0;case 21519:return n.tty?(a=T(),F[a>>2]=0):-59;case 21520:return n.tty?-28:-59;case 21537:case 21531:if(a=T(),!n.F.pa)throw new H(59);return n.F.pa(n,t,a);case 21523:return n.tty?(n.tty.R.sa&&(o=[24,80],a=T(),ge[a>>1]=o[0],ge[a+2>>1]=o[1]),0):-59;default:return-28}}catch(e){if("ErrnoError"!==e.name)throw e;return-e.L}},d:function(e,t,r,n){Se=n;try{var a=t=t?G(pe,t):"";if("/"===a.charAt(0))t=a;else{var o=-100===e?"/":re(e).path;if(0==a.length)throw new H(44);t=o+"/"+a}var i=n?T():0;return 64&r&&(i&=-19),de(t,r,i).fd}catch(e){if("ErrnoError"!==e.name)throw e;return-e.L}},i:()=>b(""),h:()=>{},k:(e,t)=>{if(Fe[e]&&(clearTimeout(Fe[e].id),delete Fe[e]),!t)return 0;var r=setTimeout(()=>{delete Fe[e],Te(()=>qe(e,performance.now()))},t);return Fe[e]={id:r,Ia:t},0},l:(e,t,r,n)=>{var a=(new Date).getFullYear(),o=new Date(a,0,1).getTimezoneOffset();a=new Date(a,6,1).getTimezoneOffset(),ve[e>>2]=60*Math.max(o,a),F[t>>2]=Number(o!=a),e=(t=e=>{var t=Math.abs(e);return`UTC${e>=0?"-":"+"}${String(Math.floor(t/60)).padStart(2,"0")}${String(t%60).padStart(2,"0")}`})(o),t=t(a),a<o?(L(e,pe,r,17),L(t,pe,n,17)):(L(e,pe,n,17),L(t,pe,r,17))},e:function(e,t,r){return e>=0&&e<=3?(ye[r>>3]=BigInt(Math.round(1e3*(0===e?Date.now():performance.now())*1e3)),0):28},j:(e,t,r)=>{Me.length=0;for(var n;n=pe[t++];){var a=105!=n;r+=(a&=112!=n)&&r%8?4:0,Me.push(112==n?ve[r>>2]:106==n?ye[r>>3]:105==n?F[r>>2]:be[r>>3]),r+=a?8:4}return et[e](...Me)},f:e=>{var t=pe.length;if((e>>>=0)>2147483648)return!1;for(var r=1;r<=4;r*=2){var n=t*(1+.2/r);n=Math.min(n,e+100663296);e:{n=(Math.min(2147483648,65536*Math.ceil(Math.max(e,n)/65536))-Ke.buffer.byteLength+65535)/65536|0;try{Ke.grow(n),g();var a=1;break e}catch(e){}a=void 0}if(a)return!0}return!1},s:function(e){return(e=>function(e){if(!v){if(0===_e){var t=!1,r=!1;e((e=0)=>{if(!v&&(Le=e,t=!0,r)){_e=2,Ee(()=>Ye(Ce)),"undefined"!=typeof MainLoop&&MainLoop.oa&&MainLoop.resume(),e=!1;try{var n=function(){var e=Pe.get(F[Ce+8>>2]);return e=je.get(e),Te(e)}()}catch(t){n=t,e=!0}var a=!1;if(!Ce){var o=Ne;o&&(Ne=null,(e?o.reject:o.resolve)(n),a=!0)}if(e&&!a)throw n}}),r=!0,t||(_e=1,Ce=function(){var e=ze(10485772),t=e+12;if(ve[e>>2]=t,ve[e+4>>2]=t+10485760,t=De[0],!Ue.has(t)){var r=Re++;Ue.set(t,r),Pe.set(r,t)}return t=Ue.get(t),F[e+8>>2]=t,e}(),"undefined"!=typeof MainLoop&&MainLoop.oa&&MainLoop.pause(),Ee(()=>Ve(Ce)))}else 2===_e?(_e=0,Ee(Ze),We(Ce),Ce=null,Oe.forEach(Te)):b(`invalid state: ${_e}`);return Le}}(async t=>{t(await e())}))(()=>new Promise(t=>setTimeout(t,e)))},m:(e,t)=>{var r,n=0,a=0;for(r of Ie()){var o=t+n;ve[e+a>>2]=o,n+=L(r,pe,o,1/0)+1,a+=4}return 0},n:(e,t)=>{var r=Ie();for(var n of(ve[e>>2]=r.length,e=0,r))e+=C(n)+1;return ve[t>>2]=e,0},a:e=>{f(e,new k(e))},c:function(e){try{var t=re(e);if(null===t.fd)throw new H(8);t.da&&(t.da=null),t.node?.va();try{t.F.close&&t.F.close(t)}catch(e){throw e}finally{W[t.fd]=null}return t.fd=null,0}catch(e){if("ErrnoError"!==e.name)throw e;return e.L}},q:function(e,t,r,n){try{e:{var a=re(e);e=t;for(var o,i=t=0;i<r;i++){var s=ve[e>>2],f=ve[e+4>>2];e+=8;try{var u=a,l=s,c=f,d=o,h=S;if(c<0||d<0)throw new H(28);if(null===u.fd)throw new H(8);if(1==(2097155&u.flags))throw new H(8);if(16384==(61440&u.node.mode))throw new H(31);if(!u.F.read)throw new H(28);var m=void 0!==d;if(m){if(!u.seekable)throw new H(70)}else d=u.position;var w=u.F.read(u,h,l,c,d);m||(u.position+=w);var p=w}catch(e){if(t>0&&e instanceof H&&(6==e.L||6==e.L))break;throw e}if(p<0){var v=-1;break e}if(t+=p,p<f)break;void 0!==o&&(o+=p)}v=t}return ve[n>>2]=v,0}catch(e){if("ErrnoError"!==e.name)throw e;return e.L}},o:function(e,t,r,n){t=t<-9007199254740992||t>9007199254740992?NaN:Number(t);try{if(isNaN(t))return 22;var a=re(e);return he(a,t,r),ye[n>>3]=BigInt(a.position),a.da&&!t&&0===r&&(a.da=null),0}catch(e){if("ErrnoError"!==e.name)throw e;return e.L}},p:function(e,t,r,n){try{var a=re(e);if(e=t,1==r)var o=me(a,S,ve[e>>2],ve[e+4>>2]);else{for(var i=t=0,s=e;i<r;i++,s+=8)t+=ve[s+4>>2];var f=new Uint8Array(t);for(i=s=0;i<r;i++,e+=8){var u=ve[e>>2],l=ve[e+4>>2];f.set(pe.subarray(u,u+l),s),s+=l}o=me(a,f,0,t)}return ve[n>>2]=o,0}catch(e){if("ErrnoError"!==e.name)throw e;return e.L}},g:e=>{f(e,new k(e))}};return Qe=await async function(){function e(e){var t=Qe=e.exports;e={};for(let[r,n]of Object.entries(t))"function"==typeof n?(t=Ge(n),e[r]=t):e[r]=n;return e=Qe=e,$e=r._main=e.v,r._command=e.w,r._isSearching=e.x,We=e.y,qe=e.z,ze=e.A,Be=e.B,Je=e.C,He=e.D,e.E,e.H,e.K,e.O,Ve=e._,Xe=e.$,Ye=e.aa,Ze=e.ba,Ke=e.t,g(),Qe}var t,n={a:tt},a=r.instantiateWasm;return a?new Promise(t=>{a(n,r=>t(e(r)))}):(m??=r.locateFile?r.locateFile("stockfish.wasm",c):c+"stockfish.wasm",t=await async function(e){var t=m;if(!h&&!o)try{var r=fetch(t,{credentials:"same-origin"});return await WebAssembly.instantiateStreaming(r,e)}catch(e){p(`wasm streaming compile failed: ${e}`),p("falling back to ArrayBuffer instantiation")}return async function(e,t){try{var r=await async function(e){if(!h)try{var t=await u(e);return new Uint8Array(t)}catch{}if(e==m&&h)e=new Uint8Array(h);else{if(!l)throw"both async and sync fetching of the wasm failed";e=l(e)}return e}(e);return await WebAssembly.instantiate(r,t)}catch(e){p(`failed to asynchronously prepare wasm: ${e}`),b(e)}}(t,e)}(n),e(t.instance))}(),await async function(e=i){v||(r.noFSInit||B||(B=!0,ce("/dev/tty","/dev/stdin"),ce("/dev/tty","/dev/stdout"),ce("/dev/tty1","/dev/stderr"),de("/dev/stdin",0),de("/dev/stdout",1),de("/dev/stderr",1)),Qe.u(),J=!1,function(e=[]){var t=$e;e.unshift(s);var r,n=e.length,a=Je(4*(n+1)),o=a;for(r of e)ve[o>>2]=Ae(r),o+=4;ve[o>>2]=0;try{var i=t(n,a);f(i,new k(i))}catch(e){e instanceof k||"unwind"==e||f(1,e)}}(e))}(),r});return"object"==typeof exports&&"object"==typeof module?(module.exports=t,module.exports.default=t):"function"==typeof define&&define.amd&&define([],()=>t),t}"undefined"!=typeof globalThis&&"string"==typeof globalThis.name&&0===globalThis.name.indexOf("em-pthread")||"undefined"!=typeof global&&"[object process]"===Object.prototype.toString.call(global.process)&&"em-pthread"===require("node:worker_threads").workerData?e():"undefined"!=typeof onmessage&&("undefined"==typeof window||void 0===window.document)||"undefined"!=typeof global&&"[object process]"===Object.prototype.toString.call(global.process)?function(){var t,r,n,a,o="undefined"!=typeof global&&"[object process]"===Object.prototype.toString.call(global.process),i={},s=[],f=[];function u(e){if(i.ccall("command",null,["string"],[e],{async:/^go\b/.test(e)}),"quit"===e){try{i.terminate()}catch(e){}try{self.close()}catch(e){}try{process.exit()}catch(e){}}return!0}function l(){for(;f.length&&(!i._isSearching||!i._isSearching());)u(f.shift())}function c(e){"go"===(e=e.trim()).substring(0,2)||"setoption"===e.substring(0,9)?f.push(e):u(e),l()}function d(){if(i._isReady&&!i._isReady())return setTimeout(d,10);var e;i.onDoneSearching=function(){setTimeout(l,1)},i.processCommand=function(e){HumanLayer.command(e,c,!!(i._isSearching&&i._isSearching()))||c(e)},s.length&&(e=0,function t(){for(var r;e<s.length;){if((r=s[e++]).startsWith("sleep "))return setTimeout(t,r.slice(6));i.processCommand(r)}}())}var HumanLayer=(function(){"use strict";
var config={mode:"human",elo:3190,humanness:0.45,targetAccuracy:87,errorRate:0.0,guardrail:55,seed:0,multiPv:3,rankTau:1.0,temperature:1.15,errorMin:25,errorMax:55,unknownLoss:50,antiEngineBias:true,avoidBest:true,avoidTopN:1,bestCapPercent:0,gameTargetAccuracy:0,clockSelfMs:0,clockIncMs:0,gameAccStd:3.5,style:"balanced",styleDropMulOverride:null,styleTempMulOverride:null,stylePolicyBoostOverride:null,maiaPolicy:null,authSearch:false,model:"Mode Human (85-90% Acc) / Stockfish 19 Peak"};
var candidates=Object.create(null),moveCounter=0,bypassHuman=false;
var humanForm='steady',humanErrorCluster=0,humanGameSeed=0;
var gameLossSum=0,gameChosenCount=0;
var gameAccSum=0,gameAccCount=0;
var gameAccOffset=0,gameAccOffsetSet=false;
var lastCalAcc=null,lastCalLoss=null,lastCalMaxDrop=10,lastCalMaxLoss=250,authPass=false;
var currentPosition={fen:"startpos",moves:[]};
function clamp(value,min,max){return Math.min(max,Math.max(min,value));}
function createRng(seed){var state=(Number(seed)||0)>>>0;return function(){state=(state+0x6d2b79f5)|0;var t=Math.imul(state^(state>>>15),1|state);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};}
function sampleWeighted(items,weightOf,rng){if(!items.length)return null;var weights=items.map(function(item){var val=Number(weightOf(item));return isFinite(val)&&val>0?val:0;});var total=weights.reduce(function(sum,val){return sum+val;},0);if(!(total>0))return items[Math.floor(rng()*items.length)]||null;var threshold=rng()*total;for(var i=0;i<items.length;i+=1){threshold-=weights[i];if(threshold<=0)return items[i];}return items[items.length-1];}
function sampleSoftmax(items,logitOf,temperature,rng){var temp=Math.max(0.01,Number(temperature)||1);var logits=items.map(function(item){return Number(logitOf(item));});var finite=logits.filter(function(val){return isFinite(val);});var maxLogit=finite.length?Math.max.apply(Math,finite):0;var weights=logits.map(function(val){return isFinite(val)?Math.exp((val-maxLogit)/temp):0;});var total=weights.reduce(function(sum,val){return sum+val;},0);if(!(total>0))return items[0]||null;var threshold=rng()*total;for(var i=0;i<items.length;i+=1){threshold-=weights[i];if(threshold<=0)return items[i];}return items[items.length-1];}
function isUciMove(move){return typeof move==="string"&&/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move);}
function mateToCp(mate){if(mate===0)return 0;return mate>0?(100000-mate*100):(-100000-mate*100);}
function classifyLoss(loss){if(!isFinite(loss))return "unknown";if(loss<=0)return "best";if(loss<15)return "excellent";if(loss<35)return "good";if(loss<60)return "inaccuracy";if(loss<150)return "mistake";return "blunder";}
function isPieceSacrifice(fen,uciMove){
  if(!fen||fen==="startpos"||!isUciMove(uciMove))return false;
  var parts=fen.split(" "),rows=parts[0].split("/");
  if(rows.length!==8)return false;
  var turn=parts[1]==="b"?"b":"w";
  var board=new Array(64);
  for(var r=0;r<8;r+=1){
    var col=0,rowStr=rows[r];
    for(var k=0;k<rowStr.length;k+=1){
      var ch=rowStr[k];
      if(ch>="1"&&ch<="8"){col+=parseInt(ch,10);}
      else{board[r*8+col]=ch;col+=1;}
    }
  }
  var f1=uciMove.charCodeAt(0)-97,r1=8-parseInt(uciMove[1],10);
  var f2=uciMove.charCodeAt(2)-97,r2=8-parseInt(uciMove[3],10);
  var fromIdx=r1*8+f1,toIdx=r2*8+f2;
  var mover=board[fromIdx];
  if(!mover)return false;
  var vals={p:100,n:300,b:300,r:500,q:900,k:20000};
  var mVal=vals[mover.toLowerCase()]||0;
  if(mVal<300||mVal>900)return false;
  var cap=board[toIdx];
  var cVal=cap?(vals[cap.toLowerCase()]||0):0;
  if(mVal-cVal<200)return false;
  board[toIdx]=mover;board[fromIdx]=undefined;
  var enemyIsUpper=(turn==="b");
  function isEnemy(p){return p&&(enemyIsUpper?(p>="A"&&p<="Z"):(p>="a"&&p<="z"));}
  var minAttacker=99999;
  var pDir=enemyIsUpper?1:-1;
  var pr=r2+pDir;
  if(pr>=0&&pr<8){
    if(f2-1>=0&&isEnemy(board[pr*8+(f2-1)])&&board[pr*8+(f2-1)].toLowerCase()==="p")minAttacker=Math.min(minAttacker,100);
    if(f2+1<8&&isEnemy(board[pr*8+(f2+1)])&&board[pr*8+(f2+1)].toLowerCase()==="p")minAttacker=Math.min(minAttacker,100);
  }
  var kn=[[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
  for(var i=0;i<kn.length;i+=1){
    var nr=r2+kn[i][0],nf=f2+kn[i][1];
    if(nr>=0&&nr<8&&nf>=0&&nf<8){var np=board[nr*8+nf];if(isEnemy(np)&&np.toLowerCase()==="n")minAttacker=Math.min(minAttacker,300);}
  }
  var dirs=[[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]];
  for(var d=0;d<8;d+=1){
    var dr=dirs[d][0],df=dirs[d][1],isDiag=(d>=4);
    for(var step=1;step<8;step+=1){
      var sr=r2+dr*step,sf=f2+df*step;
      if(sr<0||sr>=8||sf<0||sf>=8)break;
      var sp=board[sr*8+sf];
      if(!sp)continue;
      if(isEnemy(sp)){
        var low=sp.toLowerCase();
        if((!isDiag&&(low==="r"||low==="q"))||(isDiag&&(low==="b"||low==="q"))){
          minAttacker=Math.min(minAttacker,vals[low]);
        }
      }
      break;
    }
  }
  return minAttacker<mVal;
}
var OPENING_FREQUENCIES_WHITE={"e2e4":0.46,"d2d4":0.35,"c2c4":0.09,"g1f3":0.07,"b1c3":0.015,"f2f4":0.008,"g2g3":0.004,"b2b3":0.003};
var OPENING_FREQUENCIES_BLACK_E4={"c7c5":0.44,"e7e5":0.30,"e7e6":0.14,"c7c6":0.08,"d7d6":0.02,"g7g6":0.01,"d7d5":0.01};
var OPENING_FREQUENCIES_BLACK_D4={"g8f6":0.48,"d7d5":0.36,"e7e6":0.08,"c7c5":0.04,"f7f5":0.02,"g7g6":0.02};
function computeMaiaPrior(movesList,fen,movesHistory,elo){
  var eloFactor=clamp(Number(elo||3190)/3190,0.1,1);
  var priorTempScale=0.5+0.5*eloFactor;
  var histLen=(movesHistory&&movesHistory.length)?movesHistory.length:0;
  var isStart=(fen==="startpos"||!fen||fen.indexOf("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR")===0);
  if(isStart&&histLen===0){
    var temp=0.70*priorTempScale;
    var logScores=movesList.map(function(m){var freq=OPENING_FREQUENCIES_WHITE[m]||0.0002;return{move:m,logScore:Math.log(freq)/temp};});
    var maxL=Math.max.apply(Math,logScores.map(function(s){return s.logScore;}));
    var exps=logScores.map(function(s){return{move:s.move,exp:Math.exp(s.logScore-maxL)};});
    var tot=exps.reduce(function(a,b){return a+b.exp;},0)||1;
    var map={};exps.forEach(function(s){map[s.move]=s.exp/tot;});
    return map;
  }
  if(isStart&&histLen===1){
    var whiteMove=movesHistory[0];
    var bookBlack=(whiteMove==="e2e4")?OPENING_FREQUENCIES_BLACK_E4:(whiteMove==="d2d4")?OPENING_FREQUENCIES_BLACK_D4:null;
    if(bookBlack){
      var tempB=0.70*priorTempScale;
      var logScoresB=movesList.map(function(m){var freq=bookBlack[m]||0.0005;return{move:m,logScore:Math.log(freq)/tempB};});
      var maxLB=Math.max.apply(Math,logScoresB.map(function(s){return s.logScore;}));
      var expsB=logScoresB.map(function(s){return{move:s.move,exp:Math.exp(s.logScore-maxLB)};});
      var totB=expsB.reduce(function(a,b){return a+b.exp;},0)||1;
      var mapB={};expsB.forEach(function(s){mapB[s.move]=s.exp/totB;});
      return mapB;
    }
  }
  var lastMove=(histLen>0)?movesHistory[histLen-1]:"";
  var lastTarget=(lastMove.length>=4)?lastMove.slice(-2):"";
  var scores=movesList.map(function(m){
    var score=1.0;
    if(lastTarget&&m.slice(-2)===lastTarget)score+=3.5;
    if(m==="e1g1"||m==="e1c1"||m==="e8g8"||m==="e8c8")score+=4.0;
    if(/^[ed][27][ed][45]$/i.test(m)||/^[c][27][c][45]$/i.test(m))score+=3.0;
    if(/^[bg][18][acfgh][36]$/i.test(m)||/^[bc][18][cefg][36]$/i.test(m))score+=3.0;
    if(/^[b-g][2-7][b-g][3-6]$/i.test(m))score+=1.0;
    if(m.slice(-2)==="f7"||m.slice(-2)==="f2")score+=2.5;
    else if(m.slice(-2)==="g7"||m.slice(-2)==="g2")score+=1.8;
    if(/^[de][18][de][1-8]$/i.test(m)||/^[c][18][c][1-8]$/i.test(m))score+=1.8;
    if(histLen<30&&(/^[e][18][df][18]$/i.test(m)||/^[g][18][h][18]$/i.test(m)||/^[c][18][b][18]$/i.test(m)))score-=2.0;
    if(/^[b][18][a][36]$/i.test(m)||/^[g][18][h][36]$/i.test(m))score-=1.5;
    return{move:m,score:Math.max(0.05,score)};
  });
  var tempM=0.70*priorTempScale;
  var maxS=Math.max.apply(Math,scores.map(function(s){return s.score;}));
  var expList=scores.map(function(s){return{move:s.move,exp:Math.exp((s.score-maxS)/tempM)};});
  var totalE=expList.reduce(function(a,b){return a+b.exp;},0)||1;
  var res={};expList.forEach(function(s){res[s.move]=s.exp/totalE;});
  return res;
}
function applyMaiaPolicy(value){
  var raw=String(value||'').trim();
  if(!raw){config.maiaPolicy=null;return;}
  var map={};
  var parts=raw.split(',');
  for(var i=0;i<parts.length;i++){
    var kv=parts[i].split(':');
    if(kv.length===2){
      var mv=kv[0].trim();
      var p=parseFloat(kv[1]);
      if(isUciMove(mv)&&isFinite(p)&&p>0)map[mv]=p;
    }
  }
  config.maiaPolicy=Object.keys(map).length?map:null;
}
function applyOption(name,value){
  var n=parseInt(value,10);
  if(name==="humantargetaccuracy"){if(isFinite(n))config.targetAccuracy=clamp(n,75,98);return;}if(name==="humanmode"){
    var v=String(value).toLowerCase();
    if(v==="human"||v==="human-failure"||v==="maia"||v==="strong"||v==="balance")config.mode=v;
    return;
  }
  if(name==="humanantiengine"){
    var b=String(value).toLowerCase();
    config.antiEngineBias=(b==="true"||b==="1"||b==="on");
    return;
  }
  if(name==="humanavoidbest"){
    var ab=String(value).toLowerCase();
    config.avoidBest=(ab==="true"||ab==="1"||ab==="on");
    return;
  }
  if(name==="humanverifyacc"){
    // Verification-stage correction: replace the stage-1 estimated accuracy with the verified one.
    var va=parseFloat(value);
    if(isFinite(va)&&lastCalAcc!==null){
      gameAccSum+=(clamp(va,0,100)-lastCalAcc);
      lastCalAcc=clamp(va,0,100);
    }
    return;
  }
  if(name==="humanauthsearch"){
    config.authSearch=String(value).toLowerCase()==="true";
    return;
  }
  if(name==="humanstyle"){
    var st=String(value||"").toLowerCase();
    if(st==="balanced"||st==="solid"||st==="tactical"||st==="aggressive"||st==="endgame"||st.indexOf("player-")===0)config.style=st;
    return;
  }
  if(!isFinite(n))return;
  if(name==="humanelo")config.elo=clamp(n,600,3190);
  else if(name==="humanness")config.humanness=clamp(n,0,100)/100;
  else if(name==="humanerrorrate")config.errorRate=clamp(n,0,100)/100;
  else if(name==="humanguardrail")config.guardrail=clamp(n,5,2000);
  else if(name==="humanseed")config.seed=clamp(n,0,2147483647);
  else if(name==="humanmultipv")config.multiPv=clamp(n,1,20);
  else if(name==="humanranktau")config.rankTau=clamp(n,10,500)/100;
  else if(name==="humantemperature")config.temperature=clamp(n,5,500)/100;
  else if(name==="humanerrormin")config.errorMin=clamp(n,0,1000);
  else if(name==="humanerrormax")config.errorMax=clamp(n,0,5000);
  else if(name==="humanunknownloss")config.unknownLoss=clamp(n,0,2000);
  else if(name==="humanavoidtopn")config.avoidTopN=clamp(n,0,5);
  else if(name==="humanbestcappercent")config.bestCapPercent=clamp(n,0,100);
  else if(name==="humangametargetaccuracy")config.gameTargetAccuracy=clamp(n,0,98);
  else if(name==="humanclockself")config.clockSelfMs=clamp(n,0,36000000);
  else if(name==="humanclockincms")config.clockIncMs=clamp(n,0,600000);
  else if(name==="humangameaccstd")config.gameAccStd=clamp(n,0,120)/10;
  else if(name==="humanstyledropmul")config.styleDropMulOverride=clamp(n,500,2000)/1000;
  else if(name==="humanstyletempmul")config.styleTempMulOverride=clamp(n,500,2000)/1000;
  else if(name==="humanstylepolicyboost")config.stylePolicyBoostOverride=clamp(n,0,3000)/1000;
}
function emitOptions(emit){
  emit("option name HumanMode type combo default human var human var balance var human-failure var maia var strong");
  emit("option name HumanElo type spin default 3190 min 600 max 3190");emit("option name HumanTargetAccuracy type spin default 88 min 75 max 98");
  emit("option name Humanness type spin default 45 min 0 max 100");
  emit("option name HumanAntiEngine type check default true");
  emit("option name HumanAvoidBest type check default true");
  emit("option name HumanAvoidTopN type spin default 1 min 0 max 5");
  emit("option name HumanBestCapPercent type spin default 0 min 0 max 100");
  emit("option name HumanGameTargetAccuracy type spin default 0 min 0 max 98");
  emit("option name HumanClockSelf type spin default 0 min 0 max 36000000");
  emit("option name HumanClockIncMs type spin default 0 min 0 max 600000");
  emit("option name HumanGameAccStd type spin default 35 min 0 max 120");
  emit("option name HumanStyle type combo default balanced var balanced var solid var tactical var aggressive var endgame var player-witty_alien var player-gothamchess var player-seanwinshand var player-masruri");
  emit("option name HumanGuardrail type spin default 55 min 5 max 2000");
  emit("option name HumanSeed type spin default 0 min 0 max 2147483647");
  emit("option name HumanMultiPV type spin default 3 min 1 max 20");
  emit("option name HumanRankTau type spin default 100 min 10 max 500");
  emit("option name HumanTemperature type spin default 115 min 5 max 500");
  emit("option name HumanErrorMin type spin default 15 min 0 max 1000");
  emit("option name HumanErrorMax type spin default 40 min 0 max 5000");
  emit("option name HumanUnknownLoss type spin default 50 min 0 max 2000");
  emit("option name HumanModel type string default Maia-3 Anti-Engine / Stockfish 19 Peak (3190 Elo)");
}
function collectInfo(line){
  var parts=line.split(/\s+/),rank=1,depth=0,cp=null,mate=null,pv=null;
  for(var i=0;i<parts.length;i+=1){
    var token=parts[i];
    if(token==="multipv"){rank=parseInt(parts[++i],10);}
    else if(token==="depth"){depth=parseInt(parts[++i],10);}
    else if(token==="score"){
      if(parts[i+1]==="cp"){cp=parseInt(parts[i+2],10);i+=2;}
      else if(parts[i+1]==="mate"){mate=parseInt(parts[i+2],10);i+=2;}
    }else if(token==="pv"){pv=parts.slice(i+1);break;}
  }
  if(!pv||!pv.length)return;
  var move=null;
  for(var j=0;j<pv.length;j+=1){if(isUciMove(pv[j])){move=pv[j];break;}}
  if(!move)return;
  var score=cp!==null?cp:(mate!==null?mateToCp(mate):null);
  if(score===null||!isFinite(score))return;
  var candidate={move:move,cp:score,rank:isFinite(rank)&&rank>0?rank:1,depth:isFinite(depth)?depth:0,pv:pv};
  var previous=candidates[candidate.rank];
  if(!previous||candidate.depth>=previous.depth){candidates[candidate.rank]=candidate;}
}
// chess.com-style accuracy: based on win% drop between best move and played move.
// win% = 50 + 50*(2/(1+exp(-0.00368208*cp)) - 1); move accuracy = 103.1668*exp(-0.04354*drop) - 3.1669
// ACC_DROP_SCALE corrects the known optimism of the raw formula (verified against 4 real chess.com games:
// raw win% drop overrated game accuracy by ~12-15 points; scaling the drop by 2.7 lands within ~2 points).
var ACC_DROP_SCALE=2.7; // canonical source: src/lib/shared/human-utils.js (bundle-local fallback; consistency tested)
function winPercentForCp(cp){ cp=clamp(Number(cp)||0,-100000,100000); return 50 + 50*(2/(1+Math.exp(-0.00368208*cp)) - 1); }
function chessComAccuracy(bestCp, cp){
  if(bestCp===null||bestCp===undefined||cp===null||cp===undefined||!isFinite(bestCp)||!isFinite(cp))return null;
  var wb=winPercentForCp(bestCp), wa=winPercentForCp(cp);
  var drop=Math.max(0, wb-wa)*ACC_DROP_SCALE;
  var acc=103.1668*Math.exp(-0.04354*drop)-3.1669;
  return clamp(acc,0,100);
}
function choose(){
  var list=[];
  for(var key in candidates){
    if(Object.prototype.hasOwnProperty.call(candidates,key)){
      var candidate=candidates[key];
      if(candidate&&isUciMove(candidate.move)&&isFinite(candidate.cp))list.push(candidate);
    }
  }
  if(!list.length)return null;
  var moveMap={};
  for(var k=0;k<list.length;k++){
    var item=list[k];
    if(!moveMap[item.move]||item.cp>moveMap[item.move].cp){moveMap[item.move]=item;}
  }
  var uniqueList=[];
  for(var mKey in moveMap){uniqueList.push(moveMap[mKey]);}
  uniqueList.sort(function(a,b){return b.cp-a.cp;});
  var bestCp=uniqueList[0].cp;
  var elo=Number(config.elo)||3190;
  var mode=config.mode;
  var movesList=uniqueList.map(function(c){return c.move;});
  var maiaPriors=computeMaiaPrior(movesList,currentPosition.fen,currentPosition.moves,elo);
  var externalMaia=(config.maiaPolicy&&typeof config.maiaPolicy==='object')?config.maiaPolicy:null;
  if(externalMaia){
    // Normalize external Maia3 policy over the candidate moves; fallback to heuristic for missing moves.
    var extSum=0,extMinPos=Infinity;
    for(var em=0;em<movesList.length;em+=1){var ep=Number(externalMaia[movesList[em]]||0);if(isFinite(ep)&&ep>0){extSum+=ep;if(ep<extMinPos)extMinPos=ep;}}
    if(extSum>0){
      // Policy floor: moves outside Maia's top-N (SF-only candidates) get a small share of the
      // smallest Maia policy instead of a fixed constant, so they stay pickable but rare.
      var floorPolicy=isFinite(extMinPos)?extMinPos*0.25:0.0005;
      var priors={};
      for(var em2=0;em2<movesList.length;em2+=1){
        var mvName=movesList[em2];
        var pv=Number(externalMaia[mvName]||0);
        priors[mvName]=(isFinite(pv)&&pv>0)?(pv/extSum):floorPolicy;
      }
      maiaPriors=priors;
    }else{
      maiaPriors=computeMaiaPrior(movesList,currentPosition.fen,currentPosition.moves,elo);
    }
  }
  var humanCandidates=[];
  for(var i=0;i<uniqueList.length;i+=1){
    var cand=uniqueList[i];
    cand.loss=Math.max(0,bestCp-cand.cp);
    cand.rank=i+1;
    cand.policy=maiaPriors[cand.move]||(0.01/movesList.length);
    cand.classification=classifyLoss(cand.loss);
    humanCandidates.push(cand);
  }
  if(!humanGameSeed)humanGameSeed=((Math.random()*4294967296)>>>0);
  var seed=config.seed||humanGameSeed;
  var rng=createRng(seed+moveCounter*2654435761);
  var errorRate=mode==="human-failure"?0.05:(config.errorRate>=0?config.errorRate:0.0);
  var gap12=(humanCandidates.length>1)?(humanCandidates[0].cp-humanCandidates[1].cp):0;
  function finish(chosen,source){
    var cls=chosen.classification;
    if(chosen.rank===1&&chosen.loss===0&&chosen.cp>=-50&&chosen.cp<900){
      if(isPieceSacrifice(currentPosition.fen,chosen.move)&&(gap12>=75||chosen.cp>=150)){
        cls="brilliant";
      }else if(gap12>=120&&chosen.cp<800){
        cls="great";
      }
    }
    chosen.classification=cls;
    return{move:chosen.move,cp:chosen.cp,loss:chosen.loss,classification:cls,humanPolicy:chosen.policy,humanRank:chosen.rank,source:source,policySource:"maia-3-anti-engine",errorRate:errorRate,pv:chosen.pv};
  }
  // === Accuracy calibration (HumanTargetAccuracy / gameTargetAccuracy) ===
  // Targets chess.com's own accuracy formula (win% drop based) so the realized accuracy
  // matches the slider instead of skewing to 95%+ in winning positions.
  if(mode!=="strong"&&mode!=="balance"&&Number(config.gameTargetAccuracy)>0&&humanCandidates.length){
    var calBase=clamp(Number(config.gameTargetAccuracy),50,99);
    // Inter-game natural variance ("off-day" / "on-fire" games). Drawn once per game from the
    // game seed so the closed loop chases the slider on average but individual games vary like
    // real players instead of being suspiciously uniform.
    var accStd=clamp(Number(config.gameAccStd)||0,0,12);
    if(!gameAccOffsetSet){
      gameAccOffsetSet=true;
      var oRng=createRng((humanGameSeed||1)+1013904223);
      var u1=Math.max(1e-6,oRng()),u2=oRng();
      var gauss=Math.sqrt(-2*Math.log(u1))*Math.cos(2*Math.PI*u2);
      gameAccOffset=clamp(gauss*accStd,-accStd*1.6,accStd*1.6);
    }
    var calAcc=clamp(calBase+gameAccOffset,50,99);
    var actualAvgAcc=gameAccCount>0?(gameAccSum/gameAccCount):calAcc;
    // Closed-loop: if we've been more accurate than target, aim below; and vice versa.
    var desired=calAcc + (calAcc-actualAvgAcc)*0.7;
    desired=clamp(desired + (rng()-0.5)*5, 35, 100);

    var calAvoid=config.avoidBest!==false&&config.antiEngineBias!==false;
    var calAvoidN=clamp(Number(config.avoidTopN),0,5); if(!isFinite(calAvoidN))calAvoidN=1;
    var winBefore=winPercentForCp(bestCp);
    var clockMs=Number(config.clockSelfMs)||0;
    var incMs=Number(config.clockIncMs)||0;
    // Clock awareness for accuracy (human-like time pressure):
    //  - under 20s (and no big increment) players rush and slip: lower the target a bit.
    //  - the old "avoid inaccuracy in scramble" filter is replaced by this, while the hard
    //    anti-blunder caps (winAfter floor, drop budget, cp cap) still apply.
    if(clockMs>0&&incMs<3000){
      if(clockMs<8000)desired=clamp(desired-5,35,100);
      else if(clockMs<20000)desired=clamp(desired-2.5,35,100);
    }
    // Style profiles (player persona, consistent per account if desired):
    var styleName=config.style||"balanced";
    var styleDropMul=1.0, styleTempMul=1.0, stylePolicyBoost=1.0;
    if(styleName==="solid"){ styleDropMul=0.8; styleTempMul=0.85; stylePolicyBoost=1.15; }
    else if(styleName==="tactical"){ styleDropMul=1.2; styleTempMul=1.15; stylePolicyBoost=0.85; }
    else if(styleName==="aggressive"){ styleDropMul=1.1; styleTempMul=1.25; stylePolicyBoost=0.9; }
    else if(styleName==="endgame"){ styleDropMul=0.9; styleTempMul=0.95; stylePolicyBoost=1.1; }
    // Player-profile overrides (set by offscreen from player-profiles.json) win over named styles.
    if(isFinite(Number(config.styleDropMulOverride)))styleDropMul=Number(config.styleDropMulOverride);
    if(isFinite(Number(config.styleTempMulOverride)))styleTempMul=Number(config.styleTempMulOverride);
    if(isFinite(Number(config.stylePolicyBoostOverride)))stylePolicyBoost=Number(config.stylePolicyBoostOverride);

    // Never throw away a forced win (mate) or an obviously won position for accuracy's sake:
    // human players do not resign a won game to hit an accuracy target.
    var bestIsMate = bestCp>=90000;
    if(bestIsMate){
      var mateChosen=humanCandidates[0];
      gameLossSum+=mateChosen.loss; gameChosenCount+=1; gameAccSum+=100; gameAccCount+=1;
      lastCalAcc=100; lastCalLoss=mateChosen.loss; lastCalMaxDrop=10; lastCalMaxLoss=250;
      var mateRes=finish(mateChosen,"maia-3-calibrated");
      mateRes.chessAcc=100;
      return mateRes;
    }

    // Hard caps: a calibrated human is allowed to slip, never to blunder.
    // maxRawDrop is in raw win% points (before ACC_DROP_SCALE); maxLossCp caps absolute centipawn loss.
    var maxRawDrop=clamp((4+(96-desired)*0.25)*styleDropMul,4,12);
    var maxLossCp=clamp(Math.round((30+(98-desired)*6)*styleDropMul),30,280);
    lastCalMaxDrop=maxRawDrop; lastCalMaxLoss=maxLossCp;

    // Build candidate pool with per-move chess.com accuracy.
    var scored=[];
    for(var ci=0;ci<humanCandidates.length;ci+=1){
      var cc=humanCandidates[ci];
      var mAcc=chessComAccuracy(bestCp, cc.cp);
      if(mAcc===null)continue;
      var winAfter=winPercentForCp(cc.cp);
      // Never deliberately fall into a lost position, into a forced mate for the opponent,
      // exceed the win% drop budget, or exceed the absolute centipawn loss cap.
      if(winAfter < Math.min(30, winBefore - 1))continue;
      if(winBefore - winAfter > maxRawDrop)continue;
      if(bestCp - cc.cp > maxLossCp)continue;
      if(cc.cp <= -90000)continue;
      var policyBonus=0.35*stylePolicyBoost*Math.log((cc.policy||0)+1e-9);
      var u = -(Math.abs(mAcc - desired))/3.0 + policyBonus;
      if(calAvoid&&calAvoidN>0&&cc.rank<=calAvoidN&&mAcc>=desired-8) u-=2.5;
      if(cc.rank===1&&mAcc<desired-1&&humanCandidates.length>1) u+=0.4;
      scored.push({c:cc, u:u, acc:mAcc});
    }
    var chosenEnt=null;
    if(scored.length){
      var calTemp=Math.max(0.1,Number(config.temperature||1.15)*0.55*styleTempMul);
      chosenEnt=sampleSoftmax(scored,function(it){return it.u;},calTemp,rng);
    }
    var calChosen=chosenEnt?chosenEnt.c:humanCandidates[0];
    var finalAcc=chosenEnt?chosenEnt.acc:100;
    gameAccSum+=finalAcc; gameAccCount+=1; lastCalAcc=finalAcc;
    gameLossSum+=calChosen.loss; gameChosenCount+=1; lastCalLoss=calChosen.loss;
    var resCal=finish(calChosen,"maia-3-calibrated");
    resCal.chessAcc=finalAcc;
    return resCal;
  }
  if(mode==="strong"){return finish(humanCandidates[0],"stockfish");}
  if(mode==="balance"){
    // Mode Balance: Score-aware steering toward a realistic ~1300-Elo human loss (~84-86% accuracy).
    // 1) Opening (moves 1-8): play clean human moves to avoid sandbagging flags.
    // 2) If equal or ahead (bestCp > -140): actively inject plausible human mistakes/blunders
    //    until evaluation settles into a realistic losing deficit (-150 to -400 cp).
    // 3) Once already clearly behind (bestCp <= -140): defend solidly like a real human trying to survive!
    var nonMatePool=humanCandidates.filter(function(c){return c.cp>-90000;});
    var safePool=nonMatePool.length?nonMatePool:humanCandidates;
    if(moveCounter>8&&bestCp>-140){
      // Prefer natural-looking moves that put us into a realistic -150..-400 cp deficit (or drop 120-420 cp)
      var deficitMoves=safePool.filter(function(c){return c.cp<=-150&&c.cp>=-420&&c.loss<=450;});
      if(deficitMoves.length&&(bestCp>60||moveCounter>11&&rng()<0.42)){
        deficitMoves.sort(function(a,b){return b.policy-a.policy;});
        return finish(deficitMoves[0],"maia-3-balance-steer");
      }
      var tacticalSlip=safePool.filter(function(c){return c.loss>=140&&c.loss<=420;});
      if(tacticalSlip.length&&(bestCp>80||moveCounter>12&&rng()<0.35)){
        tacticalSlip.sort(function(a,b){return b.policy-a.policy;});
        return finish(tacticalSlip[0],"maia-3-balance-blunder");
      }
      var steadyMistake=safePool.filter(function(c){return c.loss>=55&&c.loss<=139;});
      if(steadyMistake.length&&(bestCp>30||rng()<0.32)){
        steadyMistake.sort(function(a,b){return b.policy-a.policy;});
        return finish(steadyMistake[0],"maia-3-balance-mistake");
      }
      var mildSlip=safePool.filter(function(c){return c.loss>=20&&c.loss<=54;});
      if(mildSlip.length&&rng()<0.45){
        mildSlip.sort(function(a,b){return b.policy-a.policy;});
        return finish(mildSlip[0],"maia-3-balance-inaccuracy");
      }
    }
    // Once behind (bestCp <= -140) or during opening, play solid human chess so accuracy stays ~84-86%
    var balPool=safePool.filter(function(c){return c.loss<=45;});
    if(!balPool.length)balPool=[safePool[0]];
    var balChosen=sampleSoftmax(balPool,function(c){
      return 0.75*Math.log(c.policy+1e-9)-0.25*(c.loss/38);
    },0.75,rng);
    return finish(balChosen||balPool[0],"maia-3-balance-human");
  }
  var targetAcc=clamp(Number(config.targetAccuracy)||87,75,98);
  var isHumanTarget=targetAcc<=94;
  var defaultGuardrail=isHumanTarget?clamp(Math.round((98-targetAcc)*10),40,140):35;
  var baseGuardrail=isFinite(Number(config.guardrail))?Number(config.guardrail):defaultGuardrail;
  var dynamicGuardrail=(bestCp<-150)?Math.min(baseGuardrail,28):(bestCp<0?Math.min(baseGuardrail,45):baseGuardrail);
  var peakPool=humanCandidates.filter(function(c){return c.loss<=dynamicGuardrail;});
  if(!peakPool.length)peakPool=[humanCandidates[0]];

  // Anti-engine: avoid engine rank 1..avoidN only when a SAFE alternative exists within guardrail.
  // No forced widening: if every alternative loses more than guardrail, fall back to best move.
  var avoidBest=config.avoidBest!==false;
  var avoidN=clamp(Number(config.avoidTopN),0,5);
  if(!isFinite(avoidN))avoidN=1;
  if(avoidBest&&config.antiEngineBias!==false&&avoidN>0){
    var altPool=peakPool.filter(function(c){return c.rank>avoidN;});
    if(altPool.length)peakPool=altPool;
  }
  // Optional quota: allow rank 1 once per period when bestCapPercent > 0.
  var bestCap=clamp(Number(config.bestCapPercent),0,100);
  var capSlotActive=false;
  if(bestCap>0&&moveCounter>0&&config.antiEngineBias!==false){
    var period=Math.max(2,Math.round(100/bestCap));
    if(moveCounter%period===0&&humanCandidates[0]&&peakPool.indexOf(humanCandidates[0])===-1){
      peakPool=[humanCandidates[0]].concat(peakPool);
      capSlotActive=true;
    } else if(moveCounter%period!==0){
      var filtered=peakPool.filter(function(c){return c.rank>avoidN;});
      if(filtered.length)peakPool=filtered;
    }
  }

  if(peakPool.length===1){
    return finish(peakPool[0],"stockfish-tactical-peak");
  }
  // Human form (Markov-like mood per game) + error clustering
  var formRoll=rng();
  if(humanForm==="steady"){
    if(formRoll<0.10)humanForm="sharp";
    else if(formRoll<0.20)humanForm="loose";
  }else if(humanForm==="sharp"){
    if(formRoll<0.18)humanForm="steady";
    else if(formRoll<0.24)humanForm="loose";
  }else{
    if(formRoll<0.26)humanForm="steady";
    else if(formRoll<0.34)humanForm="sharp";
  }
  var formErrMul=humanForm==="sharp"?0.55:(humanForm==="loose"?1.7:1.0);
  var formGuardMul=humanForm==="sharp"?0.85:(humanForm==="loose"?1.15:1.0);
  if(humanErrorCluster>0){humanErrorCluster-=1;formErrMul*=2.4;formGuardMul*=1.25;}
  var gameAcc=clamp(Number(config.gameTargetAccuracy)||targetAcc,75,98);
  var effectiveGuard=Math.max(15,Math.min(200,dynamicGuardrail*formGuardMul));
  if(peakPool.length>1){
    var formPool=peakPool.filter(function(c){return c.loss<=effectiveGuard;});
    if(formPool.length)peakPool=formPool;
  }
  if(isHumanTarget&&bestCp>=-80&&bestCp<=550){
    var inaccRate=clamp((96-gameAcc)*0.020*formErrMul,0.03,0.42);
    var mistakeRate=clamp((92-gameAcc)*0.010*formErrMul,0.0,0.16);
    var roll=rng();
    if(moveCounter>6&&mistakeRate>0&&roll<mistakeRate){
      var softMistakes=peakPool.filter(function(c){return c.loss>=60&&c.loss<=Math.max(120,effectiveGuard);});
      if(softMistakes.length){
        softMistakes.sort(function(a,b){return b.policy-a.policy;});
        humanErrorCluster=2+Math.floor(rng()*2);
        return finish(softMistakes[0],"maia-3-human-mistake");
      }
    }
    var inaccMoves=peakPool.filter(function(c){return c.loss>=25&&c.loss<=Math.min(75,effectiveGuard);});
    if(inaccMoves.length&&roll<mistakeRate+inaccRate){
      inaccMoves.sort(function(a,b){return b.policy-a.policy;});
      humanErrorCluster=1+Math.floor(rng()*2);
      return finish(inaccMoves[0],"maia-3-human-inaccuracy");
    }
  }
  // Configurable error injection (HumanErrorRate / ErrorMin / ErrorMax)
  var errRateNum=mode==="human-failure"?0.05:(config.errorRate>=0?config.errorRate:0.0);
  if(errRateNum>0&&rng()<errRateNum){
    var errMin=isFinite(Number(config.errorMin))?Number(config.errorMin):25;
    var errMax=isFinite(Number(config.errorMax))?Number(config.errorMax):55;
    var errPool=humanCandidates.filter(function(c){return c.loss>=Math.min(errMin,errMax)&&c.loss<=Math.max(errMin,errMax);});
    if(errPool.length){
      errPool.sort(function(a,b){return b.policy-a.policy;});
      return finish(errPool[0],"maia-3-human-error");
    }
  }
  var humanness=isFinite(Number(config.humanness))?clamp(Number(config.humanness),0,1):0.45;
  var rankTau=isFinite(Number(config.rankTau))&&Number(config.rankTau)>0?Number(config.rankTau):1.0;
  var tau=(isHumanTarget?52:30)*rankTau;
  var eloNow=clamp(Number(config.elo||3190),600,3190);
  var eloFactor=eloNow/3190;
  var effectiveTemp=Math.max(0.05,Number(config.temperature||1.15)*(1+(1-eloFactor)*2.5));
  var antiEngine=config.antiEngineBias!==false;
  // A7: mode-specific behaviour
  if(config.mode==="maia"){ humanness=Math.max(humanness,0.9); tau=tau*0.6; }
  var soundAlts=peakPool.filter(function(c){return c.rank>1;});
  var maxAltPolicy=0;
  for(var a=0;a<soundAlts.length;a++){
    if(soundAlts[a].policy>maxAltPolicy)maxAltPolicy=soundAlts[a].policy;
  }
  var cand1=peakPool[0];
  var chosen=sampleSoftmax(peakPool,function(c){
    var u=humanness*Math.log(c.policy+1e-9)-(1-humanness)*(c.loss/tau);
    if(antiEngine){
      if(c.rank===1){
        if(capSlotActive){
          u+=0.5;
        }else if(maxAltPolicy>=0.15||maxAltPolicy>=cand1.policy*0.45){
          u-=2.2;
        }
      }else if(c.rank<=avoidN){
        u-=0.8;
      }else{
        if(c.policy>=0.20||c.policy>=cand1.policy){
          u+=0.8;
        }
      }
    }
    return u;
  },effectiveTemp,rng);
  var sel=chosen||peakPool[0];
  var sourceName=(sel.rank>1)?"maia-3-anti-engine":"maia-3-human-peak";
  return finish(sel,sourceName);
}
function command(cmd,send,isSearching){
  if(typeof cmd!=="string")return false;
  var line=cmd.trim();
  if(!line)return true;
  var lower=line.toLowerCase();
  if(lower==="uci")return false;
  if(lower==="ucinewgame"){
    candidates=Object.create(null);
    moveCounter=0;
    bypassHuman=false;
    humanForm="steady";
    humanErrorCluster=0;
    humanGameSeed=0;
    gameLossSum=0;
    gameChosenCount=0;
    gameAccSum=0;
    gameAccCount=0;
    gameAccOffset=0;
    gameAccOffsetSet=false;
    lastCalAcc=null;
    lastCalLoss=null;
    currentPosition={fen:"startpos",moves:[]};
    return false;
  }
  if(lower.indexOf("position")===0){
    var parts=line.split(/\s+/);
    var fen="startpos";
    var moves=[];
    var movesIdx=parts.indexOf("moves");
    if(parts[1]==="startpos"){fen="startpos";}
    else if(parts[1]==="fen"){
      var fenParts=movesIdx!==-1?parts.slice(2,movesIdx):parts.slice(2);
      fen=fenParts.join(" ");
    }
    if(movesIdx!==-1){moves=parts.slice(movesIdx+1);}
    currentPosition={fen:fen,moves:moves};
    return false;
  }
  if(lower==="setoption"||lower.indexOf("setoption ")===0){
    var match=/^setoption\s+name\s+(.+?)\s+value\s+(.*)$/i.exec(line);
    if(match){
      var name=match[1].trim().toLowerCase();
      var value=match[2].trim();
      if(name==="maiapolicy"){applyMaiaPolicy(value);return true;}
      if(name==="multipv"){
        var n=parseInt(value,10);
        if(isFinite(n)&&n>=1&&n<=20)config.multiPv=n;
        return false;
      }
      if(name.indexOf("human")===0){applyOption(name,value);return true;}
    }
    return false;
  }
  if(lower==="go"||lower.indexOf("go ")===0){
    bypassHuman=/^go\s+perft\b/i.test(line);
    if(config.authSearch){
      // Verification search requested by offscreen: pass raw engine output through, do not
      // count it as a move and do not run choose().
      config.authSearch=false;
      authPass=true;
      candidates=Object.create(null);
      return false;
    }
    authPass=false;
    if(!isSearching)candidates=Object.create(null);
    if(!bypassHuman){moveCounter+=1;}
    return false;
  }
  return false;
}
function emitHumanChoice(chosen,emit){
  var ponderMove=(chosen.pv&&chosen.pv.length>1)?chosen.pv[1]:null;
  var bestmoveLine="bestmove "+chosen.move+(ponderMove?(" ponder "+ponderMove):"");
  emit("info string human model="+config.model+" elo="+config.elo+" move="+chosen.move+" loss="+chosen.loss+" class="+chosen.classification+" source="+chosen.source+" maia_policy="+chosen.humanPolicy.toFixed(3)+" rank="+chosen.humanRank+" sf_eval="+chosen.cp+(chosen.chessAcc!==undefined?" cc_acc="+chosen.chessAcc.toFixed(1):"")+" capraw="+lastCalMaxDrop+" caploss="+lastCalMaxLoss);
  emit(bestmoveLine);
}
function output(line,emit){
  if(typeof line!=="string"){emit(line);return;}
  if(authPass){
    if(line.indexOf("bestmove")===0)authPass=false;
    emit(line);
    return;
  }
  if(line==="uciok"){emitOptions(emit);emit(line);return;}
  if(line.indexOf("info ")===0){collectInfo(line);emit(line);return;}
  if(line.indexOf("bestmove")===0){
    if(bypassHuman){bypassHuman=false;candidates=Object.create(null);emit(line);return;}
    var chosen=choose();
    candidates=Object.create(null);
    if(!chosen||/^bestmove\s+(0000|\(none\))/i.test(line)){emit(line);return;}
    emitHumanChoice(chosen,emit);
    return;
  }
  emit(line);
}
return {command:command,output:output,config:config};})();

o?(r=require("path"),t=r.join(__dirname,r.basename(__filename,r.extname(__filename))+".wasm"),i={locateFile:function(e){return e.indexOf(".wasm")>-1?e.indexOf(".wasm.map")>-1?t+".map":t:__filename},listener:function(e){HumanLayer.output(e,function(l){process.stdout.write(l+"\n")})}},s=process.argv.slice(2),require.main===module?(e()(i).then(d),require("readline").createInterface({input:process.stdin,output:process.stdout,completer:function(e){var t=["binc ","btime ","confidence ","depth ","infinite ","mate ","maxdepth ","maxtime ","mindepth ","mintime ","moves ","movestogo ","movetime ","ponder ","searchmoves ","shallow ","winc ","wtime "];function r(t){return 0===t.toLowerCase().indexOf(e.toLowerCase())}var n=["compiler","d","eval","flip","go ","isready","ponderhit","position fen ","position startpos","position startpos moves ","quit","setoption name Clear Hash value true","setoption name Hash value ","setoption name Minimum Thinking Time value ","setoption name Move Overhead value ","setoption name MultiPV value ","setoption name Ponder value ","setoption name Skill Level value ","setoption name Slow Mover value ","setoption name Threads value ","setoption name UCI_Chess960 value false","setoption name UCI_Chess960 value true","setoption name UCI_LimitStrength value true","setoption name UCI_LimitStrength value false","setoption name UCI_Elo value ","setoption name UCI_ShowWDL value true","setoption name UCI_ShowWDL value false","setoption name nodestime value ","stop","uci","ucinewgame"].filter(r);return n.length||(n=(e=e.replace(/^.*\s/,""))?t.filter(r):t),[n,e]},historySize:100}).on("line",function(e){e&&(i.processCommand?i.processCommand(e):s.push(e),"quit"===e&&process.exit())}).on("close",function(){process.exit()}).setPrompt("")):module.exports=function(){return e()(i).then(d),i.processCommand=function(e){s.push(e)},i}):(a=self.location.hash.substr(1).split(","),t=decodeURIComponent(a[0]||location.origin+location.pathname.replace(/\.js$/i,".wasm")),function(r){{var a,o;function s(){return function(e,t,r){var i;n&&(i=function(e,t,r){var n,a,o=e/((Date.now()-r||1)/1e3),i=0;return o>0&&e<t&&(i=(t-e)/o),{percent:e/t,loaded:e,total:t,speedBytesPerSec:o,speedText:(a=o,a<1024?Math.round(a)+" B/s":a<1048576?(a/1024).toFixed(1)+" KB/s":(a/1048576).toFixed(1)+" MB/s"),eta:i,etaText:(n=i,!n||n<0?"":n<60?Math.ceil(n)+" sec":Math.round(n/60)+" min")}}(t,r,e),o=i,a||(a=setTimeout(function(){a=null,n.postMessage(o),o.percent>=1&&(n.close(),n=null)},4)))}}(i={locateFile:function(e){return e.indexOf(".wasm")>-1?e.indexOf(".wasm.map")>-1?t+".map":r||t:self.location.href},listener:function(e){HumanLayer.output(e,function(l){postMessage(l)})}}).instantiateWasm=function(e,r){var n=s();return function(e,t){return fetch(e).then(function(e){var r=Date.now();if(!e.ok)throw new Error("HTTP "+e.status+": "+e.statusText);var n=1845971,a=0,o=e.body.getReader(),i=new ReadableStream({start:function(e){!function i(){o.read().then(function(o){var s=o.done,f=o.value;if(s)return t(r,n,n),void e.close();a+=f.byteLength,t(r,a,n),e.enqueue(f),i()}).catch(function t(r){e.error(r),t(r)})}()}}),s=new Headers(e.headers);return new Response(i,{status:e.status,statusText:e.statusText,headers:s})})}(t,n).then(function(t){return WebAssembly.instantiateStreaming(t,e)}).then(function(e){return r(e.instance,e.module),e.instance.exports}).catch(function(e){throw e})}}e()(i).then(d).catch(function(e){setTimeout(function(){throw e},1)})}(),onmessage||(onmessage=function(e){if("setoption name CanOutputEngineDownloadProgress"===e.data)postMessage("info WillOutputEngineDownloadProgress");else if(e.data.progressPort)n=e.data.progressPort;else if(i.processCommand?i.processCommand(e.data):s.push(e.data),"quit"===e.data)try{self.close()}catch(e){}}))}():"object"==typeof document&&document.currentScript?document.currentScript._exports=e():e()}();