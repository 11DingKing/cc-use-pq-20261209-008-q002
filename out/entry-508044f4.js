const page=document.body.dataset.page;
if(page==='office') {
  import('./office-1da4a806.js').then(module=>module.mount()).catch(error=>document.querySelector('#office').textContent=error.message);
} else if(page==='statement') {
  const run=async(event,kind)=>{
    const button=event.currentTarget;
    button.disabled=true;
    const output=document.querySelector('#support');
    try {
      const helpers=await import('./references-66f87c17.js');
      await helpers[kind](button.dataset,output);
    } catch(error) {output.textContent=error.message;}
    finally {button.disabled=false;}
  };
  document.getElementById('references')?.addEventListener('click',e=>run(e,'references'));
  document.getElementById('reconstruct')?.addEventListener('click',e=>run(e,'reconstruct'));
  document.getElementById('versions')?.addEventListener('click',e=>run(e,'versions'));
}
document.body.dataset.ready=page;
performance.mark('entry:'+page);
