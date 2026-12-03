"""Keep source-audio VAE work on CPU in the isolated Windows production process.

The installed ACE code is not modified. After service initialization, DiT stays
on GPU until this one-job process exits. Its CUDA-to-CPU offload is the native
crash site shown by the production log; CPU VAE decoding does not need its VRAM.
"""
from contextlib import contextmanager
from functools import wraps


def install_cpu_vae(handler, report=print):
    import torch
    vae=getattr(handler,'vae',None)
    if vae is None:raise RuntimeError('El motor no expuso el VAE para procesar la referencia.')
    vae.to(device='cpu',dtype=torch.float32)
    vae.eval()
    # Set this AFTER initialize_service: startup still offloads the models so
    # the text encoder can run before DiT occupies VRAM. ACE's model context
    # then takes its persistent-DiT branch and never calls model.to('cpu')
    # when diffusion exits (including exception unwinding).
    handler.offload_dit_to_cpu=False
    original_context=handler._load_model_context

    @contextmanager
    def context(name,*args,**kwargs):
        if name=='vae':
            report('[SALMOS] VAE stays on CPU; no CUDA load/offload cycle.')
            yield
        else:
            with original_context(name,*args,**kwargs):yield
    handler._load_model_context=context

    # Cover conditioning calls the high-level encoder; older ACE builds call
    # tiled_encode directly. Restore device even when the encoder raises.
    def cpu_encoder(fn):
        @wraps(fn)
        def run(audio,*args,**kwargs):
            device,dtype=handler.device,handler.dtype
            handler.device='cpu'
            try:
                with torch.inference_mode():result=fn(audio.to(device='cpu',dtype=torch.float32),*args,**kwargs)
            finally:handler.device=device
            return result.to(device=device,dtype=dtype)
        return run
    for name in ('_encode_audio_to_latents','tiled_encode'):
        fn=getattr(handler,name,None)
        if callable(fn):setattr(handler,name,cpu_encoder(fn))

    def cpu_decode(fn):
        @wraps(fn)
        def run(latents,*args,**kwargs):
            device=handler.device;handler.device='cpu'
            try:
                with torch.inference_mode():return fn(latents.to(device='cpu',dtype=torch.float32),*args,**kwargs)
            finally:handler.device=device
        return run
    for owner,name in ((handler,'tiled_decode'),(vae,'decode'),(vae,'encode')):
        fn=getattr(owner,name,None)
        if callable(fn):setattr(owner,name,cpu_decode(fn))
    report('[SALMOS] CPU VAE configured; DiT device='+str(handler.device)+'; DiT remains resident until this worker exits (production fix 50.16).')
