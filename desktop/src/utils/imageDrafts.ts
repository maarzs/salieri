// Attachments never enter draft recovery storage. A separate instance is
// created when the provider, model, profile or Local Only setting changes.
export class ImageDrafts {
  private entries=new Map<number,{image:string}>();
  constructor(private changed:()=>void){}
  read(id:number){ return this.entries.get(id)?.image ?? ''; }
  clear(id:number){
    if(this.entries.delete(id))this.changed();
  }
  async choose(id:number, prepare:()=>Promise<string>){
    // Reject a fifth image instead of evicting somebody's pending draft.
    if(!this.entries.has(id) && this.entries.size>=4)return false;
    const entry={image:'Preparing image…'};
    this.entries.set(id,entry);
    this.changed();
    try {
      entry.image=await prepare();
    }catch(error){
      entry.image=error instanceof Error ? error.message : 'Cannot open image.';
    }
    // A stale decoder must never restore a cleared or replaced attachment.
    if(this.entries.get(id)===entry)this.changed();
    return true;
  }
}
