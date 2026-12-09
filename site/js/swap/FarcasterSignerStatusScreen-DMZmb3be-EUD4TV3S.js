import{a as j}from"./chunk-SHKUNTU7.js";import{a as O}from"./chunk-K3IMSPXL.js";import{a as g}from"./chunk-34QN7BMM.js";import{a as I}from"./chunk-QDCWUNZ5.js";import{a as T}from"./chunk-PSORGXNX.js";import"./chunk-XGGOTEDS.js";import"./chunk-TVP44SUC.js";import"./chunk-S2XZQPRP.js";import{b as o,f as F}from"./chunk-WSJYDOZ4.js";import"./chunk-HMQCFN5H.js";import{a as E}from"./chunk-56T7T76F.js";import"./chunk-4XEZTNLO.js";import"./chunk-7N2R43XL.js";import"./chunk-LLS77TNI.js";import"./chunk-QCZJZLKO.js";import{Ab as C,Da as S,Sa as w,wb as b}from"./chunk-BPC4XHGO.js";import"./chunk-7UYL7WT2.js";import{a as M,b as D}from"./chunk-VM7T42HG.js";import"./chunk-ELJQVYAO.js";import"./chunk-FM5ZNE24.js";import"./chunk-6G6JCA7H.js";import"./chunk-UYPPQLLG.js";import"./chunk-Y5L6USHB.js";import"./chunk-QMTS4IQY.js";import"./chunk-WSGR4QHS.js";import"./chunk-TVP742HY.js";import"./chunk-MCBCTV7B.js";import"./chunk-VHSTZ34U.js";import"./chunk-YXAZDEVU.js";import"./chunk-PRPLSETK.js";import"./chunk-26Z56HJL.js";import"./chunk-6IWKEGA7.js";import"./chunk-FUMMBDSE.js";import"./chunk-XCOD3AOZ.js";import{f as y}from"./chunk-NA5WY7WT.js";var e=y(D(),1),r=y(M(),1),d=y(E(),1);var q="#8a63d2",N=({appName:m,loading:f,success:u,errorMessage:a,connectUri:t,onBack:s,onClose:n,onOpenFarcaster:i})=>(0,e.jsx)(T,d.isMobile||f?d.isIOS?{title:a?a.message:"Add a signer to Farcaster",subtitle:a?a.detail:`This will allow ${m} to add casts, likes, follows, and more on your behalf.`,icon:g,iconVariant:"loading",iconLoadingStatus:{success:u,fail:!!a},primaryCta:t&&i?{label:"Open Farcaster app",onClick:i}:void 0,onBack:s,onClose:n,watermark:!0}:{title:a?a.message:"Requesting signer from Farcaster",subtitle:a?a.detail:"This should only take a moment",icon:g,iconVariant:"loading",iconLoadingStatus:{success:u,fail:!!a},onBack:s,onClose:n,watermark:!0,children:t&&d.isMobile&&(0,e.jsx)(P,{children:(0,e.jsx)(O,{text:"Take me to Farcaster",url:t,color:q})})}:{title:"Add a signer to Farcaster",subtitle:`This will allow ${m} to add casts, likes, follows, and more on your behalf.`,onBack:s,onClose:n,watermark:!0,children:(0,e.jsxs)(R,{children:[(0,e.jsx)(V,{children:t?(0,e.jsx)(I,{url:t,size:275,squareLogoElement:g}):(0,e.jsx)($,{children:(0,e.jsx)(F,{})})}),(0,e.jsxs)(z,{children:[(0,e.jsx)(U,{children:"Or copy this link and paste it into a phone browser to open the Farcaster app."}),t&&(0,e.jsx)(j,{text:t,itemName:"link",color:q})]})]})}),P=o.div`
  margin-top: 24px;
`,R=o.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 24px;
`,V=o.div`
  padding: 24px;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 275px;
`,z=o.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
`,U=o.div`
  font-size: 0.875rem;
  text-align: center;
  color: var(--privy-color-foreground-2);
`,$=o.div`
  position: relative;
  width: 82px;
  height: 82px;
`,ee={component:()=>{let{lastScreen:m,navigateBack:f,data:u}=C(),a=b(),{requestFarcasterSignerStatus:t,closePrivyModal:s}=S(),[n,i]=(0,r.useState)(void 0),[B,k]=(0,r.useState)(!1),[_,x]=(0,r.useState)(!1),h=(0,r.useRef)([]),c=u?.farcasterSigner;(0,r.useEffect)((()=>{let A=Date.now(),l=setInterval((async()=>{if(!c?.public_key)return clearInterval(l),void i({retryable:!0,message:"Connect failed",detail:"Something went wrong. Please try again."});c.status==="approved"&&(clearInterval(l),k(!1),x(!0),h.current.push(setTimeout((()=>s({shouldCallAuthOnSuccess:!1,isSuccess:!0})),w)));let p=await t(c?.public_key),L=Date.now()-A;p.status==="approved"?(clearInterval(l),k(!1),x(!0),h.current.push(setTimeout((()=>s({shouldCallAuthOnSuccess:!1,isSuccess:!0})),w))):L>3e5?(clearInterval(l),i({retryable:!0,message:"Connect failed",detail:"The request timed out. Try again."})):p.status==="revoked"&&(clearInterval(l),i({retryable:!0,message:"Request rejected",detail:"The request was rejected. Please try again."}))}),2e3);return()=>{clearInterval(l),h.current.forEach((p=>clearTimeout(p)))}}),[]);let v=c?.status==="pending_approval"?c.signer_approval_url:void 0;return(0,e.jsx)(N,{appName:a.name,loading:B,success:_,errorMessage:n,connectUri:v,onBack:m?f:void 0,onClose:s,onOpenFarcaster:()=>{v&&(window.location.href=v)}})}};export{ee as FarcasterSignerStatusScreen,N as FarcasterSignerStatusView,ee as default};
