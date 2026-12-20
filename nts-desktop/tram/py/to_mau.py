# To mau anh, phim den trang tren Kaggle CPU cho app NTS Dung Phim (20/12/2026).
# Mo hinh: Zhang, Isola, Efros "Colorful Image Colorization" (ECCV 2016, ban Caffe colorization_release_v2,
# giay phep BSD-2), chay bang OpenCV DNN tren CPU. Tep cau hinh mang (prototxt) va 313 tam mau (pts_in_hull) dong kem
# ben duoi; trong so (129 MB) tai tu ban sao tren Hugging Face, kiem dung SHA-256 cua ban goc truoc khi dung.
# App ghi /kaggle/working/viec_to_mau.json: {"tep": [{"ten": "f01-anh.jpg"}], "bao_hoa": 1.25, "muot": 0.6}
# Tep vao nam trong /kaggle/input (bo du lieu app vua tai len). Ra /kaggle/working/ket_qua/:
#   <ten goc>-to-mau.jpg (anh), <ten goc>-to-mau.mp4 (phim, giu tieng goc), tom_tat.json, log_to_mau.txt
import base64, hashlib, json, os, shutil, subprocess, sys, time, traceback, urllib.request

W = "/kaggle/working" if os.path.isdir("/kaggle/working") else os.getcwd()
TAM = "/tmp" if os.path.isdir("/kaggle/working") else W  # mo hinh, thu vien de ngoai thu muc ra (khoi luu thanh Output)
if os.path.isdir(os.path.join(TAM, "cv4")):
    sys.path.insert(0, os.path.join(TAM, "cv4"))  # OpenCV 4 rieng (OpenCV 5 bo ham doc mo hinh Caffe)
import cv2
import numpy as np

RA = os.path.join(W, "ket_qua")
os.makedirs(RA, exist_ok=True)
LOG = os.path.join(RA, "log_to_mau.txt")


def ghi(*a):
    s = time.strftime("%H:%M:%S") + " " + " ".join(str(x) for x in a)
    print(s, flush=True)
    open(LOG, "a", encoding="utf-8").write(s + "\n")


MO_HINH_SHA = "f5af1e602646328c792e1094f9876fe9cd4c09ac46fa886e5708a1abc89137b1"
MO_HINH_BYTE = 128946764
NGUON_MO_HINH = [
    "https://huggingface.co/spaces/Th3BossC/OpenCvColourize/resolve/main/imageModel/utils/models/colorization_release_v2.caffemodel",
    "https://huggingface.co/spaces/annapurnapadmaprema-ji/Colorizer/resolve/main/colorization_release_v2.caffemodel",
    "https://huggingface.co/spaces/viveknarayan/Image_Colorization/resolve/main/colorization_release_v2.caffemodel",
    "http://eecs.berkeley.edu/~rich.zhang/projects/2016_colorization/files/demo_v2/colorization_release_v2.caffemodel",
]
PROTOTXT = 'name: "LtoAB"\n\nlayer {\n  name: "data_l"\n  type: "Input"\n  top: "data_l"\n  input_param {\n    shape { dim: 1 dim: 1 dim: 224 dim: 224 }\n  }\n}\n\n# *****************\n# ***** conv1 *****\n# *****************\nlayer {\n  name: "bw_conv1_1"\n  type: "Convolution"\n  bottom: "data_l"\n  top: "conv1_1"\n  # param {lr_mult: 0 decay_mult: 0} \n  # param {lr_mult: 0 decay_mult: 0} \n  convolution_param {\n    num_output: 64\n    pad: 1\n    kernel_size: 3\n  }\n}\nlayer {\n  name: "relu1_1"\n  type: "ReLU"\n  bottom: "conv1_1"\n  top: "conv1_1"\n}\nlayer {\n  name: "conv1_2"\n  type: "Convolution"\n  bottom: "conv1_1"\n  top: "conv1_2"\n  # param {lr_mult: 0 decay_mult: 0} \n  # param {lr_mult: 0 decay_mult: 0} \n  convolution_param {\n    num_output: 64\n    pad: 1\n    kernel_size: 3\n    stride: 2\n  }\n}\nlayer {\n  name: "relu1_2"\n  type: "ReLU"\n  bottom: "conv1_2"\n  top: "conv1_2"\n}\nlayer {\n  name: "conv1_2norm"\n  type: "BatchNorm"\n  bottom: "conv1_2"\n  top: "conv1_2norm"\n  batch_norm_param{ }\n  param {lr_mult: 0 decay_mult: 0}\n  param {lr_mult: 0 decay_mult: 0}\n  param {lr_mult: 0 decay_mult: 0}\n}\n# *****************\n# ***** conv2 *****\n# *****************\nlayer {\n  name: "conv2_1"\n  type: "Convolution"\n  # bottom: "conv1_2"\n  bottom: "conv1_2norm"\n  # bottom: "pool1"\n  top: "conv2_1"\n  # param {lr_mult: 0 decay_mult: 0} \n  # param {lr_mult: 0 decay_mult: 0} \n  convolution_param {\n    num_output: 128\n    pad: 1\n    kernel_size: 3\n  }\n}\nlayer {\n  name: "relu2_1"\n  type: "ReLU"\n  bottom: "conv2_1"\n  top: "conv2_1"\n}\nlayer {\n  name: "conv2_2"\n  type: "Convolution"\n  bottom: "conv2_1"\n  top: "conv2_2"\n  # param {lr_mult: 0 decay_mult: 0} \n  # param {lr_mult: 0 decay_mult: 0} \n  convolution_param {\n    num_output: 128\n    pad: 1\n    kernel_size: 3\n    stride: 2\n  }\n}\nlayer {\n  name: "relu2_2"\n  type: "ReLU"\n  bottom: "conv2_2"\n  top: "conv2_2"\n}\nlayer {\n  name: "conv2_2norm"\n  type: "BatchNorm"\n  bottom: "conv2_2"\n  top: "conv2_2norm"\n  batch_norm_param{ }\n  param {lr_mult: 0 decay_mult: 0}\n  param {lr_mult: 0 decay_mult: 0}\n  param {lr_mult: 0 decay_mult: 0}\n}\n# *****************\n# ***** conv3 *****\n# *****************\nlayer {\n  name: "conv3_1"\n  type: "Convolution"\n  # bottom: "conv2_2"\n  bottom: "conv2_2norm"\n  # bottom: "pool2"\n  top: "conv3_1"\n  # param {lr_mult: 0 decay_mult: 0} \n  # param {lr_mult: 0 decay_mult: 0} \n  convolution_param {\n    num_output: 256\n    pad: 1\n    kernel_size: 3\n  }\n}\nlayer {\n  name: "relu3_1"\n  type: "ReLU"\n  bottom: "conv3_1"\n  top: "conv3_1"\n}\nlayer {\n  name: "conv3_2"\n  type: "Convolution"\n  bottom: "conv3_1"\n  top: "conv3_2"\n  # param {lr_mult: 0 decay_mult: 0} \n  # param {lr_mult: 0 decay_mult: 0} \n  convolution_param {\n    num_output: 256\n    pad: 1\n    kernel_size: 3\n  }\n}\nlayer {\n  name: "relu3_2"\n  type: "ReLU"\n  bottom: "conv3_2"\n  top: "conv3_2"\n}\nlayer {\n  name: "conv3_3"\n  type: "Convolution"\n  bottom: "conv3_2"\n  top: "conv3_3"\n  # param {lr_mult: 0 decay_mult: 0} \n  # param {lr_mult: 0 decay_mult: 0} \n  convolution_param {\n    num_output: 256\n    pad: 1\n    kernel_size: 3\n    stride: 2\n  }\n}\nlayer {\n  name: "relu3_3"\n  type: "ReLU"\n  bottom: "conv3_3"\n  top: "conv3_3"\n}\nlayer {\n  name: "conv3_3norm"\n  type: "BatchNorm"\n  bottom: "conv3_3"\n  top: "conv3_3norm"\n  batch_norm_param{ }\n  param {lr_mult: 0 decay_mult: 0}\n  param {lr_mult: 0 decay_mult: 0}\n  param {lr_mult: 0 decay_mult: 0}\n}\n# *****************\n# ***** conv4 *****\n# *****************\nlayer {\n  name: "conv4_1"\n  type: "Convolution"\n  # bottom: "conv3_3"\n  bottom: "conv3_3norm"\n  # bottom: "pool3"\n  top: "conv4_1"\n  # param {lr_mult: 0 decay_mult: 0} \n  # param {lr_mult: 0 decay_mult: 0} \n  convolution_param {\n    num_output: 512\n    kernel_size: 3\n    stride: 1\n    pad: 1\n    dilation: 1\n  }\n}\nlayer {\n  name: "relu4_1"\n  type: "ReLU"\n  bottom: "conv4_1"\n  top: "conv4_1"\n}\nlayer {\n  name: "conv4_2"\n  type: "Convolution"\n  bottom: "conv4_1"\n  top: "conv4_2"\n  # param {lr_mult: 0 decay_mult: 0} \n  # param {lr_mult: 0 decay_mult: 0} \n  convolution_param {\n    num_output: 512\n    kernel_size: 3\n    stride: 1\n    pad: 1\n    dilation: 1\n  }\n}\nlayer {\n  name: "relu4_2"\n  type: "ReLU"\n  bottom: "conv4_2"\n  top: "conv4_2"\n}\nlayer {\n  name: "conv4_3"\n  type: "Convolution"\n  bottom: "conv4_2"\n  top: "conv4_3"\n  # param {lr_mult: 0 decay_mult: 0} \n  # param {lr_mult: 0 decay_mult: 0} \n  convolution_param {\n    num_output: 512\n    kernel_size: 3\n    stride: 1\n    pad: 1\n    dilation: 1\n  }\n}\nlayer {\n  name: "relu4_3"\n  type: "ReLU"\n  bottom: "conv4_3"\n  top: "conv4_3"\n}\nlayer {\n  name: "conv4_3norm"\n  type: "BatchNorm"\n  bottom: "conv4_3"\n  top: "conv4_3norm"\n  batch_norm_param{ }\n  param {lr_mult: 0 decay_mult: 0}\n  param {lr_mult: 0 decay_mult: 0}\n  param {lr_mult: 0 decay_mult: 0}\n}\n# *****************\n# ***** conv5 *****\n# *****************\nlayer {\n  name: "conv5_1"\n  type: "Convolution"\n  # bottom: "conv4_3"\n  bottom: "conv4_3norm"\n  # bottom: "pool4"\n  top: "conv5_1"\n  # param {lr_mult: 0 decay_mult: 0} \n  # param {lr_mult: 0 decay_mult: 0}   \n  convolution_param {\n    num_output: 512\n    kernel_size: 3\n    stride: 1\n    pad: 2\n    dilation: 2\n  }\n}\nlayer {\n  name: "relu5_1"\n  type: "ReLU"\n  bottom: "conv5_1"\n  top: "conv5_1"\n}\nlayer {\n  name: "conv5_2"\n  type: "Convolution"\n  bottom: "conv5_1"\n  top: "conv5_2"\n  # param {lr_mult: 0 decay_mult: 0} \n  # param {lr_mult: 0 decay_mult: 0} \n  convolution_param {\n    num_output: 512\n    kernel_size: 3\n    stride: 1\n    pad: 2\n    dilation: 2\n  }\n}\nlayer {\n  name: "relu5_2"\n  type: "ReLU"\n  bottom: "conv5_2"\n  top: "conv5_2"\n}\nlayer {\n  name: "conv5_3"\n  type: "Convolution"\n  bottom: "conv5_2"\n  top: "conv5_3"\n  # param {lr_mult: 0 decay_mult: 0} \n  # param {lr_mult: 0 decay_mult: 0} \n  convolution_param {\n    num_output: 512\n    kernel_size: 3\n    stride: 1\n    pad: 2\n    dilation: 2\n  }\n}\nlayer {\n  name: "relu5_3"\n  type: "ReLU"\n  bottom: "conv5_3"\n  top: "conv5_3"\n}\nlayer {\n  name: "conv5_3norm"\n  type: "BatchNorm"\n  bottom: "conv5_3"\n  top: "conv5_3norm"\n  batch_norm_param{ }\n  param {lr_mult: 0 decay_mult: 0}\n  param {lr_mult: 0 decay_mult: 0}\n  param {lr_mult: 0 decay_mult: 0}\n}\n# *****************\n# ***** conv6 *****\n# *****************\nlayer {\n  name: "conv6_1"\n  type: "Convolution"\n  bottom: "conv5_3norm"\n  top: "conv6_1"\n  convolution_param {\n    num_output: 512\n    kernel_size: 3\n    pad: 2\n    dilation: 2\n  }\n}\nlayer {\n  name: "relu6_1"\n  type: "ReLU"\n  bottom: "conv6_1"\n  top: "conv6_1"\n}\nlayer {\n  name: "conv6_2"\n  type: "Convolution"\n  bottom: "conv6_1"\n  top: "conv6_2"\n  convolution_param {\n    num_output: 512\n    kernel_size: 3\n    pad: 2\n    dilation: 2\n  }\n}\nlayer {\n  name: "relu6_2"\n  type: "ReLU"\n  bottom: "conv6_2"\n  top: "conv6_2"\n}\nlayer {\n  name: "conv6_3"\n  type: "Convolution"\n  bottom: "conv6_2"\n  top: "conv6_3"\n  convolution_param {\n    num_output: 512\n    kernel_size: 3\n    pad: 2\n    dilation: 2\n  }\n}\nlayer {\n  name: "relu6_3"\n  type: "ReLU"\n  bottom: "conv6_3"\n  top: "conv6_3"\n}\nlayer {\n  name: "conv6_3norm"\n  type: "BatchNorm"\n  bottom: "conv6_3"\n  top: "conv6_3norm"\n  batch_norm_param{ }\n  param {lr_mult: 0 decay_mult: 0}\n  param {lr_mult: 0 decay_mult: 0}\n  param {lr_mult: 0 decay_mult: 0}\n}\n# *****************\n# ***** conv7 *****\n# *****************\nlayer {\n  name: "conv7_1"\n  type: "Convolution"\n  bottom: "conv6_3norm"\n  top: "conv7_1"\n  convolution_param {\n    num_output: 512\n    kernel_size: 3\n    pad: 1\n    dilation: 1\n  }\n}\nlayer {\n  name: "relu7_1"\n  type: "ReLU"\n  bottom: "conv7_1"\n  top: "conv7_1"\n}\nlayer {\n  name: "conv7_2"\n  type: "Convolution"\n  bottom: "conv7_1"\n  top: "conv7_2"\n  convolution_param {\n    num_output: 512\n    kernel_size: 3\n    pad: 1\n    dilation: 1\n  }\n}\nlayer {\n  name: "relu7_2"\n  type: "ReLU"\n  bottom: "conv7_2"\n  top: "conv7_2"\n}\nlayer {\n  name: "conv7_3"\n  type: "Convolution"\n  bottom: "conv7_2"\n  top: "conv7_3"\n  convolution_param {\n    num_output: 512\n    kernel_size: 3\n    pad: 1\n    dilation: 1\n  }\n}\nlayer {\n  name: "relu7_3"\n  type: "ReLU"\n  bottom: "conv7_3"\n  top: "conv7_3"\n}\nlayer {\n  name: "conv7_3norm"\n  type: "BatchNorm"\n  bottom: "conv7_3"\n  top: "conv7_3norm"\n  batch_norm_param{ }\n  param {lr_mult: 0 decay_mult: 0}\n  param {lr_mult: 0 decay_mult: 0}\n  param {lr_mult: 0 decay_mult: 0}\n}\n# *****************\n# ***** conv8 *****\n# *****************\nlayer {\n  name: "conv8_1"\n  type: "Deconvolution"\n  bottom: "conv7_3norm"\n  top: "conv8_1"\n  convolution_param {\n    num_output: 256\n    kernel_size: 4\n    pad: 1\n    dilation: 1\n    stride: 2\n  }\n}\nlayer {\n  name: "relu8_1"\n  type: "ReLU"\n  bottom: "conv8_1"\n  top: "conv8_1"\n}\nlayer {\n  name: "conv8_2"\n  type: "Convolution"\n  bottom: "conv8_1"\n  top: "conv8_2"\n  convolution_param {\n    num_output: 256\n    kernel_size: 3\n    pad: 1\n    dilation: 1\n  }\n}\nlayer {\n  name: "relu8_2"\n  type: "ReLU"\n  bottom: "conv8_2"\n  top: "conv8_2"\n}\nlayer {\n  name: "conv8_3"\n  type: "Convolution"\n  bottom: "conv8_2"\n  top: "conv8_3"\n  convolution_param {\n    num_output: 256\n    kernel_size: 3\n    pad: 1\n    dilation: 1\n  }\n}\nlayer {\n  name: "relu8_3"\n  type: "ReLU"\n  bottom: "conv8_3"\n  top: "conv8_3"\n}\n# *******************\n# ***** Softmax *****\n# *******************\nlayer {\n  name: "conv8_313"\n  type: "Convolution"\n  bottom: "conv8_3"\n  top: "conv8_313"\n  convolution_param {\n    num_output: 313\n    kernel_size: 1\n    stride: 1\n    dilation: 1\n  }\n}\nlayer {\n  name: "conv8_313_rh"\n  type: "Scale"\n  bottom: "conv8_313"\n  top: "conv8_313_rh"\n  scale_param {\n    bias_term: false\n    filler {      type: \'constant\'      value: 2.606    }\n  }\n}\nlayer {\n  name: "class8_313_rh"\n  type: "Softmax"\n  bottom: "conv8_313_rh"\n  top: "class8_313_rh"\n}\n# ********************\n# ***** Decoding *****\n# ********************\nlayer {\n  name: "class8_ab"\n  type: "Convolution"\n  bottom: "class8_313_rh"\n  top: "class8_ab"\n  convolution_param {\n    num_output: 2\n    kernel_size: 1\n    stride: 1\n    dilation: 1\n  }\n}\nlayer {\n  name: "Silence"\n  type: "Silence"\n  bottom: "class8_ab"\n}'
PTS_B64 = "k05VTVBZAQBGAHsnZGVzY3InOiAnPGk4JywgJ2ZvcnRyYW5fb3JkZXInOiBGYWxzZSwgJ3NoYXBlJzogKDMxMywgMiksIH0gICAgICAgIAqm/////////zIAAAAAAAAApv////////88AAAAAAAAAKb/////////RgAAAAAAAACm/////////1AAAAAAAAAApv////////9aAAAAAAAAALD/////////FAAAAAAAAACw/////////x4AAAAAAAAAsP////////8oAAAAAAAAALD/////////MgAAAAAAAACw/////////zwAAAAAAAAAsP////////9GAAAAAAAAALD/////////UAAAAAAAAACw/////////1oAAAAAAAAAuv////////8AAAAAAAAAALr/////////CgAAAAAAAAC6/////////xQAAAAAAAAAuv////////8eAAAAAAAAALr/////////KAAAAAAAAAC6/////////zIAAAAAAAAAuv////////88AAAAAAAAALr/////////RgAAAAAAAAC6/////////1AAAAAAAAAAuv////////9aAAAAAAAAAMT/////////7P/////////E//////////b/////////xP////////8AAAAAAAAAAMT/////////CgAAAAAAAADE/////////xQAAAAAAAAAxP////////8eAAAAAAAAAMT/////////KAAAAAAAAADE/////////zIAAAAAAAAAxP////////88AAAAAAAAAMT/////////RgAAAAAAAADE/////////1AAAAAAAAAAxP////////9aAAAAAAAAAM7/////////4v/////////O/////////+z/////////zv/////////2/////////87/////////AAAAAAAAAADO/////////woAAAAAAAAAzv////////8UAAAAAAAAAM7/////////HgAAAAAAAADO/////////ygAAAAAAAAAzv////////8yAAAAAAAAAM7/////////PAAAAAAAAADO/////////0YAAAAAAAAAzv////////9QAAAAAAAAAM7/////////WgAAAAAAAADO/////////2QAAAAAAAAA2P/////////Y/////////9j/////////4v/////////Y/////////+z/////////2P/////////2/////////9j/////////AAAAAAAAAADY/////////woAAAAAAAAA2P////////8UAAAAAAAAANj/////////HgAAAAAAAADY/////////ygAAAAAAAAA2P////////8yAAAAAAAAANj/////////PAAAAAAAAADY/////////0YAAAAAAAAA2P////////9QAAAAAAAAANj/////////WgAAAAAAAADY/////////2QAAAAAAAAA4v/////////O/////////+L/////////2P/////////i/////////+L/////////4v/////////s/////////+L/////////9v/////////i/////////wAAAAAAAAAA4v////////8KAAAAAAAAAOL/////////FAAAAAAAAADi/////////x4AAAAAAAAA4v////////8oAAAAAAAAAOL/////////MgAAAAAAAADi/////////zwAAAAAAAAA4v////////9GAAAAAAAAAOL/////////UAAAAAAAAADi/////////1oAAAAAAAAA4v////////9kAAAAAAAAAOz/////////zv/////////s/////////9j/////////7P/////////i/////////+z/////////7P/////////s//////////b/////////7P////////8AAAAAAAAAAOz/////////CgAAAAAAAADs/////////xQAAAAAAAAA7P////////8eAAAAAAAAAOz/////////KAAAAAAAAADs/////////zIAAAAAAAAA7P////////88AAAAAAAAAOz/////////RgAAAAAAAADs/////////1AAAAAAAAAA7P////////9aAAAAAAAAAOz/////////ZAAAAAAAAAD2/////////8T/////////9v/////////O//////////b/////////2P/////////2/////////+L/////////9v/////////s//////////b/////////9v/////////2/////////wAAAAAAAAAA9v////////8KAAAAAAAAAPb/////////FAAAAAAAAAD2/////////x4AAAAAAAAA9v////////8oAAAAAAAAAPb/////////MgAAAAAAAAD2/////////zwAAAAAAAAA9v////////9GAAAAAAAAAPb/////////UAAAAAAAAAD2/////////1oAAAAAAAAA9v////////9kAAAAAAAAAAAAAAAAAAAAuv////////8AAAAAAAAAAMT/////////AAAAAAAAAADO/////////wAAAAAAAAAA2P////////8AAAAAAAAAAOL/////////AAAAAAAAAADs/////////wAAAAAAAAAA9v////////8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKAAAAAAAAAAAAAAAAAAAAFAAAAAAAAAAAAAAAAAAAAB4AAAAAAAAAAAAAAAAAAAAoAAAAAAAAAAAAAAAAAAAAMgAAAAAAAAAAAAAAAAAAADwAAAAAAAAAAAAAAAAAAABGAAAAAAAAAAAAAAAAAAAAUAAAAAAAAAAAAAAAAAAAAFoAAAAAAAAAAAAAAAAAAABkAAAAAAAAAAoAAAAAAAAAsP////////8KAAAAAAAAALr/////////CgAAAAAAAADE/////////woAAAAAAAAAzv////////8KAAAAAAAAANj/////////CgAAAAAAAADi/////////woAAAAAAAAA7P////////8KAAAAAAAAAPb/////////CgAAAAAAAAAAAAAAAAAAAAoAAAAAAAAACgAAAAAAAAAKAAAAAAAAABQAAAAAAAAACgAAAAAAAAAeAAAAAAAAAAoAAAAAAAAAKAAAAAAAAAAKAAAAAAAAADIAAAAAAAAACgAAAAAAAAA8AAAAAAAAAAoAAAAAAAAARgAAAAAAAAAKAAAAAAAAAFAAAAAAAAAACgAAAAAAAABaAAAAAAAAABQAAAAAAAAAsP////////8UAAAAAAAAALr/////////FAAAAAAAAADE/////////xQAAAAAAAAAzv////////8UAAAAAAAAANj/////////FAAAAAAAAADi/////////xQAAAAAAAAA7P////////8UAAAAAAAAAPb/////////FAAAAAAAAAAAAAAAAAAAABQAAAAAAAAACgAAAAAAAAAUAAAAAAAAABQAAAAAAAAAFAAAAAAAAAAeAAAAAAAAABQAAAAAAAAAKAAAAAAAAAAUAAAAAAAAADIAAAAAAAAAFAAAAAAAAAA8AAAAAAAAABQAAAAAAAAARgAAAAAAAAAUAAAAAAAAAFAAAAAAAAAAFAAAAAAAAABaAAAAAAAAAB4AAAAAAAAApv////////8eAAAAAAAAALD/////////HgAAAAAAAAC6/////////x4AAAAAAAAAxP////////8eAAAAAAAAAM7/////////HgAAAAAAAADY/////////x4AAAAAAAAA4v////////8eAAAAAAAAAOz/////////HgAAAAAAAAD2/////////x4AAAAAAAAAAAAAAAAAAAAeAAAAAAAAAAoAAAAAAAAAHgAAAAAAAAAUAAAAAAAAAB4AAAAAAAAAHgAAAAAAAAAeAAAAAAAAACgAAAAAAAAAHgAAAAAAAAAyAAAAAAAAAB4AAAAAAAAAPAAAAAAAAAAeAAAAAAAAAEYAAAAAAAAAHgAAAAAAAABQAAAAAAAAAB4AAAAAAAAAWgAAAAAAAAAoAAAAAAAAAJz/////////KAAAAAAAAACm/////////ygAAAAAAAAAsP////////8oAAAAAAAAALr/////////KAAAAAAAAADE/////////ygAAAAAAAAAzv////////8oAAAAAAAAANj/////////KAAAAAAAAADi/////////ygAAAAAAAAA7P////////8oAAAAAAAAAPb/////////KAAAAAAAAAAAAAAAAAAAACgAAAAAAAAACgAAAAAAAAAoAAAAAAAAABQAAAAAAAAAKAAAAAAAAAAeAAAAAAAAACgAAAAAAAAAKAAAAAAAAAAoAAAAAAAAADIAAAAAAAAAKAAAAAAAAAA8AAAAAAAAACgAAAAAAAAARgAAAAAAAAAoAAAAAAAAAFAAAAAAAAAAKAAAAAAAAABaAAAAAAAAADIAAAAAAAAAnP////////8yAAAAAAAAAKb/////////MgAAAAAAAACw/////////zIAAAAAAAAAuv////////8yAAAAAAAAAMT/////////MgAAAAAAAADO/////////zIAAAAAAAAA2P////////8yAAAAAAAAAOL/////////MgAAAAAAAADs/////////zIAAAAAAAAA9v////////8yAAAAAAAAAAAAAAAAAAAAMgAAAAAAAAAKAAAAAAAAADIAAAAAAAAAFAAAAAAAAAAyAAAAAAAAAB4AAAAAAAAAMgAAAAAAAAAoAAAAAAAAADIAAAAAAAAAMgAAAAAAAAAyAAAAAAAAADwAAAAAAAAAMgAAAAAAAABGAAAAAAAAADIAAAAAAAAAUAAAAAAAAAA8AAAAAAAAAJL/////////PAAAAAAAAACc/////////zwAAAAAAAAApv////////88AAAAAAAAALD/////////PAAAAAAAAAC6/////////zwAAAAAAAAAxP////////88AAAAAAAAAM7/////////PAAAAAAAAADY/////////zwAAAAAAAAA4v////////88AAAAAAAAAOz/////////PAAAAAAAAAD2/////////zwAAAAAAAAAAAAAAAAAAAA8AAAAAAAAAAoAAAAAAAAAPAAAAAAAAAAUAAAAAAAAADwAAAAAAAAAHgAAAAAAAAA8AAAAAAAAACgAAAAAAAAAPAAAAAAAAAAyAAAAAAAAADwAAAAAAAAAPAAAAAAAAAA8AAAAAAAAAEYAAAAAAAAAPAAAAAAAAABQAAAAAAAAAEYAAAAAAAAAkv////////9GAAAAAAAAAJz/////////RgAAAAAAAACm/////////0YAAAAAAAAAsP////////9GAAAAAAAAALr/////////RgAAAAAAAADE/////////0YAAAAAAAAAzv////////9GAAAAAAAAANj/////////RgAAAAAAAADi/////////0YAAAAAAAAA7P////////9GAAAAAAAAAPb/////////RgAAAAAAAAAAAAAAAAAAAEYAAAAAAAAACgAAAAAAAABGAAAAAAAAABQAAAAAAAAARgAAAAAAAAAeAAAAAAAAAEYAAAAAAAAAKAAAAAAAAABGAAAAAAAAADIAAAAAAAAARgAAAAAAAAA8AAAAAAAAAEYAAAAAAAAARgAAAAAAAABGAAAAAAAAAFAAAAAAAAAAUAAAAAAAAACS/////////1AAAAAAAAAAnP////////9QAAAAAAAAAKb/////////UAAAAAAAAACw/////////1AAAAAAAAAAuv////////9QAAAAAAAAAMT/////////UAAAAAAAAADO/////////1AAAAAAAAAA2P////////9QAAAAAAAAAOL/////////UAAAAAAAAADs/////////1AAAAAAAAAA9v////////9QAAAAAAAAAAAAAAAAAAAAUAAAAAAAAAAKAAAAAAAAAFAAAAAAAAAAFAAAAAAAAABQAAAAAAAAAB4AAAAAAAAAUAAAAAAAAAAoAAAAAAAAAFAAAAAAAAAAMgAAAAAAAABQAAAAAAAAADwAAAAAAAAAUAAAAAAAAABGAAAAAAAAAFoAAAAAAAAAkv////////9aAAAAAAAAAJz/////////WgAAAAAAAACm/////////1oAAAAAAAAAsP////////9aAAAAAAAAALr/////////WgAAAAAAAADE/////////1oAAAAAAAAAzv////////9aAAAAAAAAANj/////////WgAAAAAAAADi/////////1oAAAAAAAAA7P////////9aAAAAAAAAAPb/////////WgAAAAAAAAAAAAAAAAAAAFoAAAAAAAAACgAAAAAAAABaAAAAAAAAABQAAAAAAAAAWgAAAAAAAAAeAAAAAAAAAFoAAAAAAAAAKAAAAAAAAABaAAAAAAAAADIAAAAAAAAAWgAAAAAAAAA8AAAAAAAAAFoAAAAAAAAARgAAAAAAAABkAAAAAAAAAKb/////////ZAAAAAAAAACw/////////2QAAAAAAAAAuv////////9kAAAAAAAAAMT/////////ZAAAAAAAAADO/////////2QAAAAAAAAA2P////////9kAAAAAAAAAOL/////////ZAAAAAAAAADs/////////2QAAAAAAAAA9v////////9kAAAAAAAAAAAAAAAAAAAA"
DUOI_ANH = (".jpg", ".jpeg", ".png", ".webp", ".bmp", ".tif", ".tiff")
DUOI_PHIM = (".mp4", ".mov", ".m4v", ".mkv", ".avi", ".webm", ".mpg", ".mpeg")


def sha256(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for k in iter(lambda: f.read(1 << 20), b""):
            h.update(k)
    return h.hexdigest()


def tai_mo_hinh():
    dich = os.path.join(TAM, "colorization_release_v2.caffemodel")
    if os.path.isfile(dich) and os.path.getsize(dich) == MO_HINH_BYTE and sha256(dich) == MO_HINH_SHA:
        return dich
    for u in NGUON_MO_HINH:
        try:
            ghi("tai mo hinh:", u)
            req = urllib.request.Request(u, headers={"User-Agent": "nts-dung-phim"})
            with urllib.request.urlopen(req, timeout=300) as r, open(dich + ".tai", "wb") as f:
                shutil.copyfileobj(r, f, 1 << 20)
            n, h = os.path.getsize(dich + ".tai"), sha256(dich + ".tai")
            if n == MO_HINH_BYTE and h == MO_HINH_SHA:
                os.replace(dich + ".tai", dich)
                ghi("mo hinh dung ma bam, %d byte" % n)
                return dich
            ghi("bo ban nay: %d byte, sha %s" % (n, h[:16]))
        except Exception as e:
            ghi("loi tai:", e)
    raise RuntimeError("khong tai duoc mo hinh to mau tu nguon nao")


class ToMau:
    def __init__(self, bao_hoa=1.25):
        self.bao_hoa = float(bao_hoa)
        if os.environ.get("NTS_THU_GIA"):  # thu tren may lam viec: mang gia, ra mau co dinh
            self.net = None
            return
        proto = os.path.join(TAM, "colorization_deploy_v2.prototxt")
        open(proto, "w").write(PROTOTXT)
        pts_p = os.path.join(TAM, "pts_in_hull.npy")
        open(pts_p, "wb").write(base64.b64decode(PTS_B64))
        self.net = cv2.dnn.readNetFromCaffe(proto, tai_mo_hinh())
        pts = np.load(pts_p).transpose().reshape(2, 313, 1, 1).astype(np.float32)
        self.net.getLayer(self.net.getLayerId("class8_ab")).blobs = [pts]
        self.net.getLayer(self.net.getLayerId("conv8_313_rh")).blobs = [np.full([1, 313], 2.606, np.float32)]

    def ab(self, lab):
        """ab du doan o 224x224 (chua phong) tu anh Lab so thuc."""
        if self.net is None:
            l = cv2.resize(lab[:, :, 0], (224, 224))
            return np.dstack([np.full_like(l, 12.0), (l - 50) * 0.3]).astype(np.float32)
        l = cv2.resize(lab, (224, 224))[:, :, 0] - 50
        self.net.setInput(cv2.dnn.blobFromImage(l))
        return self.net.forward()[0].transpose((1, 2, 0)).astype(np.float32)

    def ghep(self, lab, ab):
        h, w = lab.shape[:2]
        ab = cv2.resize(ab, (w, h), interpolation=cv2.INTER_CUBIC) * self.bao_hoa
        ra = np.dstack([lab[:, :, :1], ab])
        bgr = cv2.cvtColor(ra, cv2.COLOR_LAB2BGR)
        return (np.clip(bgr, 0, 1) * 255).round().astype(np.uint8)


def lab_cua(bgr):
    return cv2.cvtColor(bgr.astype(np.float32) / 255.0, cv2.COLOR_BGR2LAB)


def to_anh(tm, vao, ra):
    anh = cv2.imdecode(np.fromfile(vao, np.uint8), cv2.IMREAD_COLOR)
    if anh is None:
        raise RuntimeError("khong doc duoc anh")
    lab = lab_cua(anh)
    kq = tm.ghep(lab, tm.ab(lab))
    ok, buf = cv2.imencode(".jpg", kq, [cv2.IMWRITE_JPEG_QUALITY, 95])
    if not ok:
        raise RuntimeError("khong ghi duoc anh")
    buf.tofile(ra)
    return {"rong": int(anh.shape[1]), "cao": int(anh.shape[0])}


def to_phim(tm, vao, ra, muot=0.6):
    cap = cv2.VideoCapture(vao)
    if not cap.isOpened():
        raise RuntimeError("khong mo duoc phim")
    fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
    w, h = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)), int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    tam = ra + ".hinh.mp4"
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", "%dx%d" % (w, h),
                          "-r", "%.6f" % fps, "-i", "-", "-c:v", "libx264", "-preset", "medium", "-crf", "17",
                          "-pix_fmt", "yuv420p", tam], stdin=subprocess.PIPE)
    truoc_ab, truoc_l, n, t0 = None, None, 0, time.time()
    while True:
        ok, khung = cap.read()
        if not ok:
            break
        if khung.shape[1] != w or khung.shape[0] != h:
            khung = cv2.resize(khung, (w, h))
        lab = lab_cua(khung)
        ab = tm.ab(lab)
        nho = cv2.resize(lab[:, :, 0], (64, 36))
        # lam muot mau giua cac khung (bot nhay mau); doi canh (do sang khac han) thi bat dau lai
        if truoc_ab is not None and float(np.mean(np.abs(nho - truoc_l))) < 12.0:
            ab = muot * truoc_ab + (1 - muot) * ab
        truoc_ab, truoc_l = ab, nho
        p.stdin.write(tm.ghep(lab, ab).tobytes())
        n += 1
        if n % 300 == 0:
            ghi("  %d khung, %.1f khung/giay" % (n, n / (time.time() - t0)))
    cap.release()
    p.stdin.close()
    if p.wait() != 0 or n == 0:
        raise RuntimeError("ffmpeg ghi phim loi (%d khung)" % n)
    # giu tieng goc neu co
    r = subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", tam, "-i", vao, "-map", "0:v", "-map", "1:a?", "-c:v", "copy",
                        "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", ra])
    if r.returncode != 0:
        shutil.move(tam, ra)
    else:
        os.remove(tam)
    return {"rong": w, "cao": h, "khung": n, "fps": round(fps, 3), "giay": round(n / fps, 2)}


def tim_tep(ten):
    for goc in ("/kaggle/input", os.path.join(W, "vao")):
        for d, _, fs in os.walk(goc):
            if ten in fs:
                return os.path.join(d, ten)
    return None


def main():
    v = json.load(open(os.path.join(W, "viec_to_mau.json"), encoding="utf-8"))
    tm = ToMau(v.get("bao_hoa", 1.25))
    kq = []
    for x in v.get("tep", []):
        ten = x["ten"]
        goc = tim_tep(ten)
        stem, duoi = os.path.splitext(ten)
        muc = {"ten": ten}
        t = time.time()
        try:
            if not goc:
                raise RuntimeError("khong thay tep trong /kaggle/input")
            if duoi.lower() in DUOI_ANH:
                ra = stem + "-to-mau.jpg"
                muc.update(to_anh(tm, goc, os.path.join(RA, ra)))
            elif duoi.lower() in DUOI_PHIM:
                ra = stem + "-to-mau.mp4"
                muc.update(to_phim(tm, goc, os.path.join(RA, ra), float(v.get("muot", 0.6))))
            else:
                raise RuntimeError("duoi tep chua ho tro: " + duoi)
            muc.update(ra=ra, dat=True, giay_lam=round(time.time() - t, 1))
            ghi("xong", ten, "->", ra, "%.1f s" % (time.time() - t))
        except Exception as e:
            muc.update(dat=False, loi=str(e)[:400])
            ghi("HONG", ten, e)
            traceback.print_exc()
        kq.append(muc)
    json.dump({"tep": kq, "dat": sum(1 for m in kq if m.get("dat")), "hong": [m["ten"] for m in kq if not m.get("dat")]},
              open(os.path.join(RA, "tom_tat.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        ghi("LOI CHUNG", e)
        traceback.print_exc()
        raise
