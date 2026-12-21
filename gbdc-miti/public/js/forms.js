/* Form validation: red line + message under each invalid field; strong-password meter. Server re-checks everything. */
window.initForms=function(root){
const pw=v=>v.length<10?'At least 10 characters.':v.length>72?'At most 72 characters.':/\s/.test(v)?'No spaces allowed.':!/[a-z]/.test(v)?'Add a lowercase letter.':!/[A-Z]/.test(v)?'Add an uppercase letter.':!/[0-9]/.test(v)?'Add a number.':!/[^A-Za-z0-9]/.test(v)?'Add a symbol (! @ # $ ...).':'';
const R={
 name:v=>/^[\p{L}][\p{L} .'-]{1,79}$/u.test(v.trim())?'':'Enter your full name (letters only, 2–80 characters).',
 email:v=>/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim())&&v.length<=120?'':'Enter a valid email address.',
 phone:v=>!v||/^[0-9+\-\s]{7,15}$/.test(v)?'':'Enter a valid phone number.',
 subject:v=>v.trim().length>=3&&v.length<=120?'':'Subject must be 3–120 characters.',
 message:v=>v.trim().length>=10&&v.length<=2000?'':'Message must be 10–2000 characters.',
 username:v=>/^[a-zA-Z0-9_.]{4,30}$/.test(v)?'':'4–30 characters: letters, numbers, dot or underscore.',
 required:v=>v.trim()?'':'This field is required.',
 password:pw,
 file:v=>v?'':'Please choose a file (PDF or image).',
 confirm:(v,f)=>v===f.querySelector('[data-pw]').value?'':'Passwords do not match.'
};
root.querySelectorAll('form[data-validate]').forEach(f=>{
 if(f.dataset.wired)return;f.dataset.wired=1;
 const fields=[...f.querySelectorAll('.field[data-rule]')];
 const check=fd=>{const i=fd.querySelector('input,textarea,select'),m=R[fd.dataset.rule](i.value,f);fd.classList.toggle('invalid',!!m);fd.classList.toggle('valid',!m&&!!i.value);fd.querySelector('.msg').textContent=m;return !m};
 const meter=()=>{const m=f.querySelector('.meter'),p=f.querySelector('[data-pw]');if(!m||!p)return;const v=p.value;const n=[v.length>=10,/[a-z]/.test(v),/[A-Z]/.test(v),/[0-9]/.test(v),/[^A-Za-z0-9]/.test(v),v.length>=14].filter(Boolean).length;const s=v?Math.max(1,Math.min(4,Math.ceil(n*4/6))):0;m.dataset.s=s;m.querySelector('span').textContent=['','Weak','Fair','Good','Strong'][s]};
 fields.forEach(fd=>{const i=fd.querySelector('input,textarea,select');
  i.addEventListener('blur',()=>check(fd));i.addEventListener('change',()=>check(fd));
  i.addEventListener('input',()=>{if(fd.classList.contains('invalid')||fd.dataset.rule=='password')check(fd);if(i.hasAttribute('data-pw')){meter();const c=fields.find(x=>x.dataset.rule=='confirm');if(c&&c.querySelector('input').value)check(c)}})});
 f.addEventListener('submit',e=>{let ok=true;fields.forEach(fd=>{if(!check(fd))ok=false});if(!ok){e.preventDefault();e.stopImmediatePropagation();const bad=f.querySelector('.invalid input,.invalid textarea,.invalid select');if(bad)bad.focus()}});
});};
document.addEventListener('DOMContentLoaded',()=>initForms(document));